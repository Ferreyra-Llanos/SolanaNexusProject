import 'server-only';

import type { AppSupabaseClient } from '@/lib/auth';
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

/** Inicio del período en ISO (UTC). `today` = desde las 00:00 UTC. */
function periodStart(period: Period, now = new Date()): string | null {
  if (period === 'all') return null;
  if (period === 'today') {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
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
  /** Ventas pagadas del período, para agrupar por día/hora en la zona horaria del navegador. */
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
