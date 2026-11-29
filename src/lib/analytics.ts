import 'server-only';

import type { AppSupabaseClient } from '@/lib/auth';
import { startOfBusinessDay } from '@/lib/business-time';
import { customerAlias } from '@/lib/customer-alias';
import { fromMicroUnits, toMicroUnits } from '@/lib/solana';
import type { OrderItem } from '@/types/database';

/**
 * Métricas de ventas calculadas con datos reales de Supabase. Las usan la
 * página /ventas y las herramientas del asistente de IA.
 * Solo cuentan órdenes PAID. Los montos se suman en micro-unidades (bigint).
 */

export const PERIODS = ['today', '7d', '30d', '90d', 'all'] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_LABELS: Record<Period, string> = {
  today: 'hoy',
  '7d': 'últimos 7 días',
  '30d': 'últimos 30 días',
  '90d': 'últimos 90 días',
  all: 'desde el inicio',
};

/** Inicio del período en ISO. `today` = desde las 00:00 en la zona horaria del negocio. */
function periodStart(period: Period, now = new Date()): string | null {
  if (period === 'all') return null;
  if (period === 'today') {
    return startOfBusinessDay(now).toISOString();
  }
  const days = Number.parseInt(period, 10);
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

const PAGE_SIZE = 1000; // límite por defecto de filas de la API de Supabase
const MAX_ROWS = 20_000;

type PaidOrderRow = { total_usdc: number; items: OrderItem[]; paid_at: string | null };

/** Órdenes PAID con paid_at en [since, until). Ambos límites opcionales. */
async function fetchPaidOrdersInRange(
  supabase: AppSupabaseClient,
  storeId: string,
  since: string | null,
  until: string | null = null,
) {
  const rows: PaidOrderRow[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    let query = supabase
      .from('orders')
      .select('total_usdc, items, paid_at')
      .eq('store_id', storeId)
      .eq('status', 'PAID')
      .order('paid_at', { ascending: false })
      .range(from, from + PAGE_SIZE - 1);
    if (since) query = query.gte('paid_at', since);
    if (until) query = query.lt('paid_at', until);
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return rows;
}

async function fetchPaidOrders(supabase: AppSupabaseClient, storeId: string, period: Period) {
  const since = periodStart(period);
  return { rows: await fetchPaidOrdersInRange(supabase, storeId, since), since };
}

export interface SalesSummary {
  period: Period;
  periodLabel: string;
  since: string | null;
  revenueUsdc: string;
  salesCount: number;
  averageTicketUsdc: string;
  unitsSold: number;
}

export async function getSalesSummary(
  supabase: AppSupabaseClient,
  storeId: string,
  period: Period,
): Promise<SalesSummary> {
  const { rows, since } = await fetchPaidOrders(supabase, storeId, period);
  let revenue = 0n;
  let units = 0;
  for (const order of rows) {
    revenue += toMicroUnits(order.total_usdc);
    for (const item of order.items) units += item.quantity;
  }
  const count = rows.length;
  return {
    period,
    periodLabel: PERIOD_LABELS[period],
    since,
    revenueUsdc: fromMicroUnits(revenue),
    salesCount: count,
    averageTicketUsdc: fromMicroUnits(count ? revenue / BigInt(count) : 0n),
    unitsSold: units,
  };
}

export interface TopProduct {
  productId: string;
  name: string;
  unitsSold: number;
  revenueUsdc: string;
}

export async function getTopProducts(
  supabase: AppSupabaseClient,
  storeId: string,
  period: Period,
  limit = 5,
): Promise<{ period: Period; periodLabel: string; products: TopProduct[] }> {
  const { rows } = await fetchPaidOrders(supabase, storeId, period);
  const byProduct = new Map<string, { name: string; units: number; revenue: bigint }>();
  for (const order of rows) {
    for (const item of order.items) {
      const entry = byProduct.get(item.product_id) ?? { name: item.name, units: 0, revenue: 0n };
      entry.units += item.quantity;
      entry.revenue += toMicroUnits(item.unit_price_usdc) * BigInt(item.quantity);
      byProduct.set(item.product_id, entry);
    }
  }
  const products = [...byProduct.entries()]
    .sort(([, a], [, b]) => b.units - a.units || (b.revenue > a.revenue ? 1 : b.revenue < a.revenue ? -1 : 0))
    .slice(0, limit)
    .map(([productId, e]) => ({
      productId,
      name: e.name,
      unitsSold: e.units,
      revenueUsdc: fromMicroUnits(e.revenue),
    }));
  return { period, periodLabel: PERIOD_LABELS[period], products };
}

export interface LowStockProduct {
  productId: string;
  name: string;
  stock: number;
}

export async function getLowStockProducts(
  supabase: AppSupabaseClient,
  storeId: string,
  threshold = 5,
): Promise<{ threshold: number; products: LowStockProduct[] }> {
  const { data, error } = await supabase
    .from('products')
    .select('id, name, stock')
    .eq('store_id', storeId)
    .lte('stock', threshold)
    .order('stock', { ascending: true });
  if (error) throw error;
  return {
    threshold,
    products: data.map((p) => ({ productId: p.id, name: p.name, stock: p.stock })),
  };
}

// -----------------------------------------------------------------------------
// Panel de /ventas: KPIs con comparación, conversión, ranking e inventario
// -----------------------------------------------------------------------------

export const DASHBOARD_RANGES = [7, 30, 90] as const;
export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

const DAY_MS = 24 * 60 * 60 * 1000;

interface PeriodKpis {
  revenueUsdc: string;
  salesCount: number;
  averageTicketUsdc: string;
  unitsSold: number;
  /** Órdenes creadas en el período (cualquier estado) y cuántas de ellas se pagaron. */
  checkoutsCreated: number;
  checkoutsPaid: number;
}

export interface SalesDashboard {
  days: DashboardRange;
  /** Límites como ISO; el período anterior es [previousSince, since). */
  since: string;
  until: string;
  previousSince: string;
  current: PeriodKpis;
  previous: PeriodKpis;
  /** Ventas pagadas del período, para agrupar por día/hora en la zona horaria del negocio. */
  sales: { paidAt: string; totalUsdc: string }[];
  /** Todos los productos vendidos en el período, de mayor a menor ingreso. */
  productRevenue: { productId: string; name: string; unitsSold: number; revenueUsdc: string; share: number }[];
  /** Productos con stock y su velocidad de venta en el período. */
  inventory: {
    productId: string;
    name: string;
    stock: number;
    unitsSold: number;
    /** Días hasta agotarse al ritmo del período; null si no tuvo ventas. */
    daysLeft: number | null;
  }[];
}

function summarize(rows: PaidOrderRow[]) {
  let revenue = 0n;
  let units = 0;
  for (const order of rows) {
    revenue += toMicroUnits(order.total_usdc);
    for (const item of order.items) units += item.quantity;
  }
  return { revenue, count: rows.length, units };
}

async function countCheckouts(
  supabase: AppSupabaseClient,
  storeId: string,
  since: string,
  until: string,
  onlyPaid: boolean,
) {
  let query = supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('store_id', storeId)
    .gte('created_at', since)
    .lt('created_at', until);
  if (onlyPaid) query = query.eq('status', 'PAID');
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

export async function getSalesDashboard(
  supabase: AppSupabaseClient,
  storeId: string,
  days: DashboardRange,
  now = new Date(),
): Promise<SalesDashboard> {
  const until = now.toISOString();
  const since = new Date(now.getTime() - days * DAY_MS).toISOString();
  const previousSince = new Date(now.getTime() - 2 * days * DAY_MS).toISOString();

  const [currentRows, previousRows, created, paid, prevCreated, prevPaid, productsResult] = await Promise.all([
    fetchPaidOrdersInRange(supabase, storeId, since, until),
    fetchPaidOrdersInRange(supabase, storeId, previousSince, since),
    countCheckouts(supabase, storeId, since, until, false),
    countCheckouts(supabase, storeId, since, until, true),
    countCheckouts(supabase, storeId, previousSince, since, false),
    countCheckouts(supabase, storeId, previousSince, since, true),
    supabase.from('products').select('id, name, stock').eq('store_id', storeId),
  ]);
  if (productsResult.error) throw productsResult.error;

  const toKpis = (rows: PaidOrderRow[], createdCount: number, paidCount: number): PeriodKpis => {
    const s = summarize(rows);
    return {
      revenueUsdc: fromMicroUnits(s.revenue),
      salesCount: s.count,
      averageTicketUsdc: fromMicroUnits(s.count ? s.revenue / BigInt(s.count) : 0n),
      unitsSold: s.units,
      checkoutsCreated: createdCount,
      checkoutsPaid: paidCount,
    };
  };

  // Ingresos y unidades por producto en el período actual.
  const byProduct = new Map<string, { name: string; units: number; revenue: bigint }>();
  let totalRevenue = 0n;
  for (const order of currentRows) {
    for (const item of order.items) {
      const lineRevenue = toMicroUnits(item.unit_price_usdc) * BigInt(item.quantity);
      const entry = byProduct.get(item.product_id) ?? { name: item.name, units: 0, revenue: 0n };
      entry.units += item.quantity;
      entry.revenue += lineRevenue;
      byProduct.set(item.product_id, entry);
      totalRevenue += lineRevenue;
    }
  }

  const productRevenue = [...byProduct.entries()]
    .sort(([, a], [, b]) => (b.revenue > a.revenue ? 1 : b.revenue < a.revenue ? -1 : b.units - a.units))
    .map(([productId, e]) => ({
      productId,
      name: e.name,
      unitsSold: e.units,
      revenueUsdc: fromMicroUnits(e.revenue),
      share: totalRevenue > 0n ? Number((e.revenue * 10_000n) / totalRevenue) / 10_000 : 0,
    }));

  const inventory = productsResult.data.map((p) => {
    const unitsSold = byProduct.get(p.id)?.units ?? 0;
    const dailyRate = unitsSold / days;
    return {
      productId: p.id,
      name: p.name,
      stock: p.stock,
      unitsSold,
      daysLeft: dailyRate > 0 ? p.stock / dailyRate : null,
    };
  });

  return {
    days,
    since,
    until,
    previousSince,
    current: toKpis(currentRows, created, paid),
    previous: toKpis(previousRows, prevCreated, prevPaid),
    sales: currentRows
      .filter((o): o is PaidOrderRow & { paid_at: string } => o.paid_at !== null)
      .map((o) => ({ paidAt: o.paid_at, totalUsdc: fromMicroUnits(toMicroUnits(o.total_usdc)) })),
    productRevenue,
    inventory,
  };
}

// -----------------------------------------------------------------------------
// Nivel 2: clientes anónimos (orders.customer_ref)
// -----------------------------------------------------------------------------
// Un "cliente" es una wallet, identificada por una huella anónima por tienda.
// Si alguien paga con dos wallets cuenta como dos clientes, y una wallet
// compartida cuenta como uno: es una aproximación, no una identidad exacta.

interface CustomerPeriodStats {
  /** Clientes distintos que compraron en el período. */
  uniqueCustomers: number;
  /** Su primera compra fue dentro del período. */
  newCustomers: number;
  /** Ya habían comprado antes del período. */
  returningCustomers: number;
  /** Ventas pagadas del período con cliente identificado / total de ventas pagadas. */
  identifiedSales: number;
  totalSales: number;
}

export interface CustomerMetrics {
  days: DashboardRange;
  since: string;
  until: string;
  current: CustomerPeriodStats;
  previous: CustomerPeriodStats;
  /** Desde la primera venta hasta el fin del período. */
  lifetime: {
    customers: number;
    /** Clientes con 2 o más compras. */
    repeatCustomers: number;
    repeatRate: number | null;
    averageLifetimeValueUsdc: string;
    averageOrdersPerCustomer: number | null;
  };
  /** Ventas identificadas del período, para el gráfico de nuevos vs recurrentes. */
  orders: { paidAt: string; kind: 'new' | 'returning' }[];
  /** Mejores clientes del período por monto, con seudónimo (nunca la wallet ni la huella completa). */
  topCustomers: {
    alias: string;
    orders: number;
    spentUsdc: string;
    lifetimeOrders: number;
    lifetimeSpentUsdc: string;
    firstPurchaseAt: string;
    isNew: boolean;
  }[];
}

type IdentifiedOrderRow = { customer_ref: string; paid_at: string; total_usdc: number };

async function fetchIdentifiedOrders(supabase: AppSupabaseClient, storeId: string, until: string) {
  const rows: IdentifiedOrderRow[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('orders')
      .select('customer_ref, paid_at, total_usdc')
      .eq('store_id', storeId)
      .eq('status', 'PAID')
      .not('customer_ref', 'is', null)
      .lt('paid_at', until)
      .order('paid_at', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data as IdentifiedOrderRow[]));
    if (data.length < PAGE_SIZE) break;
  }
  return rows;
}

async function countPaidInRange(supabase: AppSupabaseClient, storeId: string, since: string, until: string) {
  const { count, error } = await supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('store_id', storeId)
    .eq('status', 'PAID')
    .gte('paid_at', since)
    .lt('paid_at', until);
  if (error) throw error;
  return count ?? 0;
}

export async function getCustomerMetrics(
  supabase: AppSupabaseClient,
  storeId: string,
  days: DashboardRange,
  now = new Date(),
): Promise<CustomerMetrics> {
  const until = now.toISOString();
  const since = new Date(now.getTime() - days * DAY_MS).toISOString();
  const previousSince = new Date(now.getTime() - 2 * days * DAY_MS).toISOString();

  const [rows, totalCurrent, totalPrevious] = await Promise.all([
    fetchIdentifiedOrders(supabase, storeId, until),
    countPaidInRange(supabase, storeId, since, until),
    countPaidInRange(supabase, storeId, previousSince, since),
  ]);

  // Historial por cliente, en orden cronológico (rows ya viene ordenado por paid_at).
  const customers = new Map<string, { first: string; orders: number; spent: bigint }>();
  const orders: CustomerMetrics['orders'] = [];
  const inPeriod = new Map<string, { orders: number; spent: bigint }>();

  for (const row of rows) {
    const amount = toMicroUnits(row.total_usdc);
    const existing = customers.get(row.customer_ref);
    const isFirst = !existing;
    customers.set(row.customer_ref, {
      first: existing?.first ?? row.paid_at,
      orders: (existing?.orders ?? 0) + 1,
      spent: (existing?.spent ?? 0n) + amount,
    });

    if (row.paid_at >= since) {
      orders.push({ paidAt: row.paid_at, kind: isFirst ? 'new' : 'returning' });
      const p = inPeriod.get(row.customer_ref) ?? { orders: 0, spent: 0n };
      p.orders += 1;
      p.spent += amount;
      inPeriod.set(row.customer_ref, p);
    }
  }

  const periodStats = (from: string, to: string, totalSales: number): CustomerPeriodStats => {
    const buyers = new Set<string>();
    let identifiedSales = 0;
    for (const row of rows) {
      if (row.paid_at >= from && row.paid_at < to) {
        buyers.add(row.customer_ref);
        identifiedSales += 1;
      }
    }
    let newCustomers = 0;
    for (const ref of buyers) if (customers.get(ref)!.first >= from) newCustomers += 1;
    return {
      uniqueCustomers: buyers.size,
      newCustomers,
      returningCustomers: buyers.size - newCustomers,
      identifiedSales,
      totalSales,
    };
  };

  let lifetimeSpent = 0n;
  let lifetimeOrders = 0;
  let repeatCustomers = 0;
  for (const c of customers.values()) {
    lifetimeSpent += c.spent;
    lifetimeOrders += c.orders;
    if (c.orders >= 2) repeatCustomers += 1;
  }
  const customerCount = customers.size;

  const topCustomers = [...inPeriod.entries()]
    .sort(([, a], [, b]) => (b.spent > a.spent ? 1 : b.spent < a.spent ? -1 : b.orders - a.orders))
    .slice(0, 10)
    .map(([ref, p]) => {
      const c = customers.get(ref)!;
      return {
        alias: customerAlias(ref),
        orders: p.orders,
        spentUsdc: fromMicroUnits(p.spent),
        lifetimeOrders: c.orders,
        lifetimeSpentUsdc: fromMicroUnits(c.spent),
        firstPurchaseAt: c.first,
        isNew: c.first >= since,
      };
    });

  return {
    days,
    since,
    until,
    current: periodStats(since, until, totalCurrent),
    previous: periodStats(previousSince, since, totalPrevious),
    lifetime: {
      customers: customerCount,
      repeatCustomers,
      repeatRate: customerCount ? repeatCustomers / customerCount : null,
      averageLifetimeValueUsdc: fromMicroUnits(customerCount ? lifetimeSpent / BigInt(customerCount) : 0n),
      averageOrdersPerCustomer: customerCount ? lifetimeOrders / customerCount : null,
    },
    orders,
    topCustomers,
  };
}
