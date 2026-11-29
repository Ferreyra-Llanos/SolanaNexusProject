import { describe, expect, it, vi } from 'vitest';

const { createAdminClient } = vi.hoisted(() => ({ createAdminClient: vi.fn() }));

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient }));
vi.mock('@/lib/solana', () => ({
  explorerTxUrl: (signature: string) => `https://explorer.solana.com/tx/${signature}`,
  fromMicroUnits: (value: bigint) => String(value),
  getPaymentMint: () => null,
  getRpc: () => ({}),
  toMicroUnits: (value: number | string) => BigInt(value),
  verifySolanaTransaction: vi.fn().mockResolvedValue({ status: 'PENDING' }),
}));
vi.mock('@/lib/solana-unlinked', () => ({ findUnlinkedTransfer: vi.fn() }));
vi.mock('@/lib/customer-ref', () => ({ computeCustomerRef: vi.fn(), isCustomerRefConfigured: () => false }));
vi.mock('@/lib/receipts', () => ({ isReceiptsConfigured: () => false, registerReceipt: vi.fn() }));

import { POST } from './route';

describe('POST /api/verify', () => {
  it('rejects an invalid order id without querying Supabase', async () => {
    const response = await POST(new Request('http://localhost/api/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: 'invalid' }),
    }));

    expect(response.status).toBe(400);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('returns FAILED for an expired order with no confirmed payment', async () => {
    const order = {
      id: '00000000-0000-4000-8000-000000000001',
      status: 'PENDING',
      order_hash: 'a'.repeat(64),
      store_id: '00000000-0000-4000-8000-000000000002',
      reference_key: '11111111111111111111111111111111',
      recipient_address: '11111111111111111111111111111111',
      total_usdc: 1,
      created_at: new Date(Date.now() - 31 * 60_000).toISOString(),
      expires_at: new Date(Date.now() - 60_000).toISOString(),
    };
    const maybeSingle = vi.fn().mockResolvedValue({ data: order, error: null });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    const rpc = vi.fn().mockResolvedValue({ error: null });
    createAdminClient.mockReturnValue({ from: () => ({ select }), rpc });

    const response = await POST(new Request('http://localhost/api/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: order.id }),
    }));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ status: 'FAILED', orderId: order.id });
    expect(rpc).toHaveBeenCalledWith('expire_pending_orders', { p_order_id: order.id });
  });
});
