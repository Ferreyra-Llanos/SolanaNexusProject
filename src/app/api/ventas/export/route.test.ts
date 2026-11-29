import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requireStore, from, builder, result } = vi.hoisted(() => {
  const result: { data: unknown[]; error: Error | null } = { data: [], error: null };
  const builder: Record<string, ReturnType<typeof vi.fn>> & {
    then: (resolve: (value: typeof result) => unknown, reject: (error: unknown) => unknown) => Promise<unknown>;
  } = {} as never;
  for (const method of ['select', 'eq', 'gte', 'lt', 'order', 'range']) {
    builder[method] = vi.fn(() => builder);
  }
  builder.then = (resolve, reject) => Promise.resolve(result).then(resolve, reject);
  const from = vi.fn(() => ({ select: builder.select }));
  const requireStore = vi.fn();
  return { requireStore, from, builder, result };
});

vi.mock('@/lib/auth', () => ({ requireStore }));

import { GET } from './route';

describe('GET /api/ventas/export', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    result.data = [];
    result.error = null;
    requireStore.mockResolvedValue({ supabase: { from }, store: { id: 'store-1' } });
  });

  it('rejects unsupported periods', async () => {
    const response = await GET(new Request('http://localhost/api/ventas/export?dias=365'));

    expect(response.status).toBe(400);
    expect(requireStore).not.toHaveBeenCalled();
  });

  it('exports only the authenticated store paid sales with their proof fields', async () => {
    result.data = [{
      id: 'order-1',
      paid_at: '2026-11-28T15:04:05.000Z',
      total_usdc: 12.5,
      items: [{ product_id: 'product-1', name: 'Mate', unit_price_usdc: '12.500000', quantity: 1 }],
      order_hash: 'a'.repeat(64),
      tx_signature: 'signature-1',
      receipt_address: null,
      receipt_signature: null,
    }];

    const response = await GET(new Request('http://localhost/api/ventas/export?dias=30'));
    const csv = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/csv');
    expect(response.headers.get('content-disposition')).toMatch(/vertice-ventas-30d-\d{4}-\d{2}-\d{2}\.csv/);
    expect(csv).toContain('order_hash_sha256');
    expect(csv).toContain('"' + 'a'.repeat(64) + '","signature-1"');
    expect(builder.eq).toHaveBeenCalledWith('store_id', 'store-1');
    expect(builder.eq).toHaveBeenCalledWith('status', 'PAID');
    expect(builder.gte).toHaveBeenCalledWith('paid_at', expect.any(String));
  });
});
