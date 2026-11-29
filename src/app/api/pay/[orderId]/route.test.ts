import { CreateTransferError } from '@solana/pay';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { createAdminClient, buildTransactionRequest, expireStalePendingOrders, checkPersistentRateLimit } = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  buildTransactionRequest: vi.fn(),
  expireStalePendingOrders: vi.fn(),
  checkPersistentRateLimit: vi.fn(),
}));

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient }));
vi.mock('@/lib/solana-pay-tx', () => ({ buildTransactionRequest }));
vi.mock('@/lib/order-expiry', () => ({ expireStalePendingOrders }));
vi.mock('@/lib/rate-limit', () => ({ checkPersistentRateLimit }));

import { GET, OPTIONS, POST } from './route';

const ORDER_ID = '00000000-0000-4000-8000-000000000001';
const BUYER = '9ZSoLSReiv5EFY3WjiHF398XhKGo95zeHZL34B5LPou9';
const ctx = (orderId = ORDER_ID) => ({ params: Promise.resolve({ orderId }) });

function pendingOrder(overrides: Record<string, unknown> = {}) {
  return {
    id: ORDER_ID,
    status: 'PENDING',
    total_usdc: 0.05,
    reference_key: '11111111111111111111111111111111',
    recipient_address: '11111111111111111111111111111112',
    order_hash: 'ab'.repeat(32),
    expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    stores: { name: 'Maskay' },
    ...overrides,
  };
}

function mockOrder(order: unknown) {
  const maybeSingle = vi.fn().mockResolvedValue({ data: order, error: null });
  createAdminClient.mockReturnValue({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }) });
}

function post(body: unknown, orderId = ORDER_ID) {
  return POST(
    new Request(`https://vertice.test/api/pay/${orderId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    ctx(orderId),
  );
}

describe('/api/pay/[orderId] (Solana Pay transaction request)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkPersistentRateLimit.mockResolvedValue({ ok: true });
    expireStalePendingOrders.mockResolvedValue(undefined);
  });

  it('GET devuelve nombre e ícono con CORS abierto', async () => {
    const response = GET(new Request(`https://vertice.test/api/pay/${ORDER_ID}`));
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    await expect(response.json()).resolves.toEqual({ label: 'VERTICE', icon: 'https://vertice.test/vertice-icon.svg' });
    expect(OPTIONS().status).toBe(204);
  });

  it('devuelve la transacción para una orden pendiente', async () => {
    mockOrder(pendingOrder());
    buildTransactionRequest.mockResolvedValue('BASE64TX');

    const response = await post({ account: BUYER });

    expect(response.status).toBe(200);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
    await expect(response.json()).resolves.toEqual({ transaction: 'BASE64TX', message: 'Maskay · #00000000' });
    const [, account, url] = buildTransactionRequest.mock.calls[0];
    expect(account).toBe(BUYER);
    expect(url).toContain(`memo=${'ab'.repeat(32)}`);
    expect(url).toContain('reference=11111111111111111111111111111111');
    expect(expireStalePendingOrders).toHaveBeenCalledWith(ORDER_ID);
  });

  it('rechaza un id inválido o una cuenta inválida sin consultar la base', async () => {
    expect((await post({ account: BUYER }, 'no-es-uuid')).status).toBe(404);
    expect((await post({ account: 'no-es-una-wallet' })).status).toBe(400);
    expect(createAdminClient).not.toHaveBeenCalled();
  });

  it('rechaza órdenes pagadas, vencidas o inexistentes', async () => {
    mockOrder(pendingOrder({ status: 'PAID' }));
    expect((await post({ account: BUYER })).status).toBe(409);

    mockOrder(pendingOrder({ status: 'FAILED' }));
    expect((await post({ account: BUYER })).status).toBe(409);

    mockOrder(pendingOrder({ expires_at: new Date(Date.now() - 1000).toISOString() }));
    expect((await post({ account: BUYER })).status).toBe(409);

    mockOrder(null);
    expect((await post({ account: BUYER })).status).toBe(404);
    expect(buildTransactionRequest).not.toHaveBeenCalled();
  });

  it('explica la falta de saldo de la wallet', async () => {
    mockOrder(pendingOrder());
    buildTransactionRequest.mockRejectedValue(new CreateTransferError('insufficient funds'));

    const response = await post({ account: BUYER });

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ message: expect.stringContaining('saldo suficiente') });
  });

  it('respeta el límite de solicitudes', async () => {
    checkPersistentRateLimit.mockResolvedValue({ ok: false, retryAfterSec: 30 });
    expect((await post({ account: BUYER })).status).toBe(429);
  });
});
