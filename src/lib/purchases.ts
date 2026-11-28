import 'server-only';

import {
  getBase64Encoder,
  getPublicKeyFromAddress,
  isAddress,
  isSignatureBytes,
  verifySignature,
  type Address,
} from '@solana/kit';

import type { AppSupabaseClient } from '@/lib/auth';
import { computeCustomerRef } from '@/lib/customer-ref';
import { buildPurchasesMessage, PURCHASES_SIGNATURE_MAX_AGE_MS } from '@/lib/purchases-message';
import { fromMicroUnits, toMicroUnits } from '@/lib/solana';
import type { OrderItem } from '@/types/database';

/**
 * "Mis compras" con la wallet.
 *
 * 1. El comprador firma un mensaje (purchases-message.ts) que demuestra que la
 *    wallet es suya. Se verifica con su clave pública (Ed25519).
 * 2. Se calcula su huella anónima en cada tienda (la misma del Nivel 2) y se
 *    buscan las órdenes pagadas con esas huellas.
 * La wallet no se guarda en ningún lado: solo se usa durante la consulta.
 */

const CLOCK_SKEW_MS = 60_000;
const REF_CHUNK = 100; // huellas por consulta (límite de largo de URL)
const MAX_STORES = 5_000;
const MAX_PURCHASES = 200;

export async function verifyPurchasesSignature({
  address,
  host,
  issuedAt,
  signatureBase64,
  now = Date.now(),
}: {
  address: string;
  host: string;
  issuedAt: string;
  signatureBase64: string;
  now?: number;
}): Promise<boolean> {
  if (!isAddress(address)) return false;

  const issued = Date.parse(issuedAt);
  if (Number.isNaN(issued)) return false;
  if (now - issued > PURCHASES_SIGNATURE_MAX_AGE_MS || issued - now > CLOCK_SKEW_MS) return false;

  let signature: Uint8Array;
  try {
    signature = new Uint8Array(getBase64Encoder().encode(signatureBase64));
  } catch {
    return false;
  }
  if (!isSignatureBytes(signature)) return false;

  const message = new TextEncoder().encode(buildPurchasesMessage({ address, host, issuedAt }));
  try {
    const publicKey = await getPublicKeyFromAddress(address as Address);
    return await verifySignature(publicKey, signature, message);
  } catch {
    return false;
  }
}

export interface Purchase {
  orderId: string;
  storeName: string;
  storeSlug: string;
  totalUsdc: string;
  paidAt: string;
  /** Resumen legible: "2× Café, 1× Taza". */
  summary: string;
}

/** Compras pagadas de una wallet en todas las tiendas, de la más nueva a la más vieja. */
export async function getPurchasesForWallet(supabase: AppSupabaseClient, wallet: string): Promise<Purchase[]> {
  const stores: { id: string; name: string; slug: string }[] = [];
  for (let from = 0; from < MAX_STORES; from += 1000) {
    const { data, error } = await supabase
      .from('stores')
      .select('id, name, slug')
      .order('id', { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    stores.push(...data);
    if (data.length < 1000) break;
  }

  // Huella de esta wallet en cada tienda.
  const storeByRef = new Map<string, { name: string; slug: string }>();
  for (const store of stores) {
    const ref = await computeCustomerRef(store.id, wallet);
    if (!ref) throw new Error('Falta CUSTOMER_REF_SECRET');
    storeByRef.set(ref, store);
  }

  const refs = [...storeByRef.keys()];
  const purchases: Purchase[] = [];
  for (let i = 0; i < refs.length; i += REF_CHUNK) {
    const { data, error } = await supabase
      .from('orders')
      .select('id, customer_ref, total_usdc, paid_at, items')
      .eq('status', 'PAID')
      .in('customer_ref', refs.slice(i, i + REF_CHUNK));
    if (error) throw error;
    for (const o of data as { id: string; customer_ref: string; total_usdc: number; paid_at: string; items: OrderItem[] }[]) {
      const store = storeByRef.get(o.customer_ref);
      if (!store) continue;
      purchases.push({
        orderId: o.id,
        storeName: store.name,
        storeSlug: store.slug,
        totalUsdc: fromMicroUnits(toMicroUnits(o.total_usdc)),
        paidAt: o.paid_at,
        summary: o.items.map((it) => `${it.quantity}× ${it.name}`).join(', '),
      });
    }
  }

  return purchases.sort((a, b) => (a.paidAt < b.paidAt ? 1 : -1)).slice(0, MAX_PURCHASES);
}
