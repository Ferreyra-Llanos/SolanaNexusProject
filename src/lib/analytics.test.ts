import { describe, expect, it } from 'vitest';

import { createFakeSupabase } from '@/test/fake-supabase';

import { getLowStockProducts, getSalesDashboard, getSalesSummary, getTopProducts } from './analytics';

const NOW = new Date('2026-11-28T12:00:00Z');
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const item = (product_id: string, name: string, unit_price_usdc: string, quantity: number) => ({
  product_id,
  name,
  unit_price_usdc,
  quantity,
});
const paid = (store_id: string, d: number, total_usdc: number, items: ReturnType<typeof item>[]) => ({
  store_id,
  status: 'PAID',
  total_usdc,
  items,
  paid_at: daysAgo(d),
  created_at: daysAgo(d),
});
const pending = (store_id: string, d: number) => ({
  store_id,
  status: 'PENDING',
  total_usdc: 5,
  items: [],
  paid_at: null,
  created_at: daysAgo(d),
});

function fixture() {
  return createFakeSupabase({
    orders: [
      // período actual (últimos 7 días)
      paid('S', 1, 10.1, [item('a', 'Café', '3.3', 2), item('b', 'Taza', '3.5', 1)]),
      paid('S', 2, 6.6, [item('a', 'Café', '3.3', 2)]),
      pending('S', 3),
      // período anterior (7 a 14 días)
      paid('S', 9, 3.5, [item('b', 'Taza', '3.5', 1)]),
      pending('S', 10),
      pending('S', 11),
      // más viejo
      paid('S', 40, 1, [item('c', 'Sticker', '0.5', 2)]),
      // otra tienda: nunca debe contar
      paid('OTRA', 1, 999, [item('z', 'Ajeno', '999', 1)]),
    ],
    products: [
      { id: 'a', store_id: 'S', name: 'Café', stock: 2 },
      { id: 'b', store_id: 'S', name: 'Taza', stock: 0 },
      { id: 'c', store_id: 'S', name: 'Sticker', stock: 40 },
      { id: 'z', store_id: 'OTRA', name: 'Ajeno', stock: 1 },
    ],
  });
}

describe('getSalesDashboard', () => {
  it('calcula los KPIs del período y del anterior', async () => {
    const d = await getSalesDashboard(fixture(), 'S', 7, NOW);

    expect(d.current).toEqual({
      revenueUsdc: '16.700000',
      salesCount: 2,
      averageTicketUsdc: '8.350000',
      unitsSold: 5,
      checkoutsCreated: 3,
      checkoutsPaid: 2,
    });
    expect(d.previous).toMatchObject({ revenueUsdc: '3.500000', salesCount: 1, checkoutsCreated: 3, checkoutsPaid: 1 });
  });

  it('ordena los productos por ingresos con su participación', async () => {
    const d = await getSalesDashboard(fixture(), 'S', 7, NOW);
    expect(d.productRevenue.map((p) => [p.name, p.revenueUsdc, p.unitsSold])).toEqual([
      ['Café', '13.200000', 4],
      ['Taza', '3.500000', 1],
    ]);
    const shares = d.productRevenue.reduce((s, p) => s + p.share, 0);
    expect(shares).toBeCloseTo(1, 3);
  });

  it('estima los días de stock al ritmo del período', async () => {
    const d = await getSalesDashboard(fixture(), 'S', 7, NOW);
    const byName = Object.fromEntries(d.inventory.map((p) => [p.name, p]));
    expect(byName['Café'].daysLeft).toBeCloseTo(3.5); // 2 en stock / (4 vendidas / 7 días)
    expect(byName['Taza'].stock).toBe(0);
    expect(byName['Sticker'].daysLeft).toBeNull(); // sin ventas en el período
    expect(byName['Ajeno']).toBeUndefined();
  });

  it('entrega las ventas del período para los gráficos', async () => {
    const d = await getSalesDashboard(fixture(), 'S', 7, NOW);
    expect(d.sales).toHaveLength(2);
    expect(d.sales.every((s) => s.paidAt >= d.since && s.paidAt < d.until)).toBe(true);
  });
});

describe('getSalesSummary / getTopProducts / getLowStockProducts', () => {
  it('suma solo ventas pagadas de la tienda, sin errores de redondeo', async () => {
    const s = await getSalesSummary(fixture(), 'S', 'all');
    expect(s.salesCount).toBe(4);
    expect(s.revenueUsdc).toBe('21.200000');
  });

  it('ordena el top por unidades y desempata por ingresos', async () => {
    const top = await getTopProducts(fixture(), 'S', 'all', 3);
    // Taza y Sticker venden 2 unidades cada uno; Taza gana por ingresos (7.00 vs 1.00).
    expect(top.products.map((p) => [p.name, p.unitsSold, p.revenueUsdc])).toEqual([
      ['Café', 4, '13.200000'],
      ['Taza', 2, '7.000000'],
      ['Sticker', 2, '1.000000'],
    ]);
  });

  it('lista el stock bajo de menor a mayor', async () => {
    const low = await getLowStockProducts(fixture(), 'S', 5);
    expect(low.products.map((p) => [p.name, p.stock])).toEqual([
      ['Taza', 0],
      ['Café', 2],
    ]);
  });
});
