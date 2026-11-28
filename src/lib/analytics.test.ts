import { describe, expect, it } from 'vitest';

import { createFakeSupabase } from '@/test/fake-supabase';

import {
  getCustomerMetrics,
  getLowStockProducts,
  getSalesDashboard,
  getSalesSummary,
  getTopProducts,
} from './analytics';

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

describe('getCustomerMetrics (clientes anónimos)', () => {
  const A = 'a'.repeat(64);
  const B = 'b'.repeat(64);
  const C = 'c'.repeat(64);
  const sale = (customer_ref: string | null, d: number, total_usdc: number, store_id = 'S') => ({
    ...paid(store_id, d, total_usdc, []),
    customer_ref,
  });

  function customersFixture() {
    return createFakeSupabase({
      orders: [
        sale(A, 40, 10), // A compró hace 40 días (antes de los dos períodos)
        sale(A, 2, 5), // ...y volvió en el período actual -> recurrente
        sale(B, 3, 8), // B: primera compra en el período actual -> nuevo
        sale(B, 1, 2), // B vuelve dentro del mismo período (sigue siendo nuevo en el período)
        sale(C, 10, 4), // C: solo en el período anterior
        sale(null, 1, 3), // venta vieja sin cliente identificado
        sale(A, 1, 999, 'OTRA'), // otra tienda: no cuenta
        { ...pending('S', 1), customer_ref: A },
      ],
    });
  }

  it('cuenta clientes únicos, nuevos y recurrentes por período', async () => {
    const m = await getCustomerMetrics(customersFixture(), 'S', 7, NOW);
    expect(m.current).toEqual({ uniqueCustomers: 2, newCustomers: 1, returningCustomers: 1, identifiedSales: 3, totalSales: 4 });
    expect(m.previous).toEqual({ uniqueCustomers: 1, newCustomers: 1, returningCustomers: 0, identifiedSales: 1, totalSales: 1 });
  });

  it('calcula recompra y valor de vida sobre todo el historial', async () => {
    const m = await getCustomerMetrics(customersFixture(), 'S', 7, NOW);
    expect(m.lifetime).toEqual({
      customers: 3,
      repeatCustomers: 2, // A y B
      repeatRate: 2 / 3,
      averageLifetimeValueUsdc: '9.666666', // (15 + 10 + 4) / 3
      averageOrdersPerCustomer: 5 / 3,
    });
  });

  it('marca cada venta del período como de cliente nuevo o recurrente', async () => {
    const m = await getCustomerMetrics(customersFixture(), 'S', 7, NOW);
    expect(m.orders.map((o) => o.kind)).toEqual(['new', 'returning', 'returning']); // B(1ª), A, B(2ª)
  });

  it('ordena los mejores clientes por monto y solo expone seudónimos', async () => {
    const m = await getCustomerMetrics(customersFixture(), 'S', 7, NOW);
    expect(m.topCustomers.map((c) => [c.alias, c.spentUsdc, c.orders, c.isNew])).toEqual([
      ['Cliente #BBBBBB', '10.000000', 2, true],
      ['Cliente #AAAAAA', '5.000000', 1, false],
    ]);
    expect(JSON.stringify(m)).not.toContain(A); // la huella completa nunca sale
  });
});
