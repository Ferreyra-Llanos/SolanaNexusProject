import { generateKeyPair, getAddressFromPublicKey, getBase64Decoder, signBytes } from '@solana/kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createFakeSupabase } from '@/test/fake-supabase';

import { computeCustomerRef } from './customer-ref';
import { getPurchasesForWallet, verifyPurchasesSignature } from './purchases';
import { buildPurchasesMessage } from './purchases-message';

const HOST = 'localhost:3000';
const NOW = Date.parse('2026-11-28T21:00:00Z');

async function signedRequest(issuedAt = new Date(NOW).toISOString(), host = HOST) {
  const keys = await generateKeyPair();
  const address = await getAddressFromPublicKey(keys.publicKey);
  const message = new TextEncoder().encode(buildPurchasesMessage({ address, host, issuedAt }));
  const signature = getBase64Decoder().decode(await signBytes(keys.privateKey, message));
  return { address, issuedAt, signatureBase64: signature };
}

describe('verifyPurchasesSignature', () => {
  it('acepta una firma válida y reciente', async () => {
    const req = await signedRequest();
    expect(await verifyPurchasesSignature({ ...req, host: HOST, now: NOW })).toBe(true);
  });

  it('rechaza una firma hecha para otro sitio', async () => {
    const req = await signedRequest(undefined, 'sitio-falso.com');
    expect(await verifyPurchasesSignature({ ...req, host: HOST, now: NOW })).toBe(false);
  });

  it('rechaza una firma de hace más de 5 minutos o del futuro', async () => {
    const old = await signedRequest(new Date(NOW - 6 * 60_000).toISOString());
    expect(await verifyPurchasesSignature({ ...old, host: HOST, now: NOW })).toBe(false);
    const future = await signedRequest(new Date(NOW + 5 * 60_000).toISOString());
    expect(await verifyPurchasesSignature({ ...future, host: HOST, now: NOW })).toBe(false);
  });

  it('rechaza si la firma es de otra wallet', async () => {
    const mine = await signedRequest();
    const other = await signedRequest();
    expect(
      await verifyPurchasesSignature({ ...mine, signatureBase64: other.signatureBase64, host: HOST, now: NOW }),
    ).toBe(false);
  });

  it('rechaza firmas mal formadas', async () => {
    const req = await signedRequest();
    expect(await verifyPurchasesSignature({ ...req, signatureBase64: 'abc', host: HOST, now: NOW })).toBe(false);
    expect(await verifyPurchasesSignature({ ...req, address: 'no-es-wallet', host: HOST, now: NOW })).toBe(false);
  });
});

describe('getPurchasesForWallet', () => {
  beforeEach(() => vi.stubEnv('CUSTOMER_REF_SECRET', 's'.repeat(64)));
  afterEach(() => vi.unstubAllEnvs());

  it('encuentra las compras pagadas de la wallet en todas las tiendas', async () => {
    const wallet = 'Fcp3fmRigW4P4r4LmwxveQriT3yEkNXp32FkcNkQifK';
    const otherWallet = '9kx1fmRigW4P4r4LmwxveQriT3yEkNXp32FkcNkLMdm';
    const refA = await computeCustomerRef('store-a', wallet);
    const refB = await computeCustomerRef('store-b', wallet);
    const refOther = await computeCustomerRef('store-a', otherWallet);
    const item = (name: string, quantity: number) => ({ product_id: name, name, unit_price_usdc: '1', quantity });

    const supabase = createFakeSupabase({
      stores: [
        { id: 'store-a', name: 'Café Uno', slug: 'cafe-uno' },
        { id: 'store-b', name: 'Taller Dos', slug: 'taller-dos' },
      ],
      orders: [
        { id: 'o1', customer_ref: refA, status: 'PAID', total_usdc: 2, paid_at: '2026-11-28T10:00:00Z', items: [item('Café', 2)] },
        { id: 'o2', customer_ref: refB, status: 'PAID', total_usdc: 1.5, paid_at: '2026-11-28T12:00:00Z', items: [item('Llavero', 1)] },
        { id: 'o3', customer_ref: refOther, status: 'PAID', total_usdc: 9, paid_at: '2026-11-28T13:00:00Z', items: [item('Ajeno', 1)] },
        { id: 'o4', customer_ref: refA, status: 'PENDING', total_usdc: 5, paid_at: null, items: [item('Sin pagar', 1)] },
      ],
    });

    const purchases = await getPurchasesForWallet(supabase, wallet);
    expect(purchases.map((p) => [p.orderId, p.storeName, p.totalUsdc, p.summary])).toEqual([
      ['o2', 'Taller Dos', '1.500000', '1× Llavero'],
      ['o1', 'Café Uno', '2.000000', '2× Café'],
    ]);
  });
});
