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

async function fetchPaidOrders(supabase: AppSupabaseClient, storeId: string, period: Period) {
  const since = periodStart(period);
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
    const { data, error } = await query;
    if (error) throw error;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return { rows, since };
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
