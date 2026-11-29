import { CreateTransferError } from '@solana/pay';
import { createSolanaRpc } from '@solana/kit';
import { z } from 'zod';

import { clientIp } from '@/lib/ai-privacy';
import { expireStalePendingOrders } from '@/lib/order-expiry';
import { checkPersistentRateLimit } from '@/lib/rate-limit';
import { createSolanaPayUrl, fromMicroUnits, getRpcUrl, isValidSolanaAddress, toMicroUnits } from '@/lib/solana';
import { buildTransactionRequest } from '@/lib/solana-pay-tx';
import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Solana Pay "transaction request" de una orden: /api/pay/<orderId>.
 * El QR del pago contiene `solana:https://<sitio>/api/pay/<orderId>`.
 *  - GET: la wallet pide nombre e ícono para mostrar al comprador.
 *  - POST { account }: la wallet manda la cuenta que va a pagar y recibe la
 *    transacción sin firmar (Memo con el order_hash + transferencia con la
 *    reference). /api/verify la confirma igual que cualquier otro pago.
 * Especificación: https://docs.solanapay.com/spec#specification-transaction-request
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Accept-Encoding',
};

/** Mismo bucket que el checkout, con su propia clave ("pay:<ip>"). */
const PAY_RATE_LIMIT = { bucket: 'checkout', limit: 30, windowMs: 10 * 60 * 1000 } as const;

const TRANSFER_ERRORS: Record<string, string> = {
  'sender not found': 'Tu wallet no tiene SOL en Devnet. Cárgalo en faucet.solana.com.',
  'insufficient funds': 'Tu wallet no tiene saldo suficiente en Devnet para este pago.',
  'sender not initialized': 'Tu wallet no tiene el token de pago en Devnet.',
  'recipient not initialized': 'La billetera de la tienda todavía no puede recibir este token.',
};

function fail(status: number, message: string) {
  // La especificación pide un código HTTP de error; `message` lo muestran algunas wallets.
  return Response.json({ message, error: { code: 'PAY_REQUEST_FAILED', message } }, { status, headers: CORS_HEADERS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export function GET(request: Request) {
  const origin = new URL(request.url).origin;
  return Response.json({ label: 'VERTICE', icon: `${origin}/vertice-icon.svg` }, { headers: CORS_HEADERS });
}

export async function POST(request: Request, ctx: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await ctx.params;
  if (!z.uuid().safeParse(orderId).success) return fail(404, 'Pedido no encontrado.');

  try {
    const limit = await checkPersistentRateLimit(`pay:${clientIp(request)}`, PAY_RATE_LIMIT);
    if (!limit.ok) return fail(429, `Demasiados intentos. Prueba de nuevo en ${limit.retryAfterSec} s.`);
  } catch (error) {
    console.error('[pay] rate limit unavailable', error);
    return fail(503, 'El pago no está disponible temporalmente. Intenta de nuevo.');
  }

  let account: unknown;
  try {
    account = ((await request.json()) as { account?: unknown } | null)?.account;
  } catch {
    return fail(400, 'Solicitud inválida.');
  }
  if (typeof account !== 'string' || !isValidSolanaAddress(account)) return fail(400, 'Cuenta de wallet inválida.');

  try {
    await expireStalePendingOrders(orderId);
    const { data: order, error } = await createAdminClient()
      .from('orders')
      .select('id, status, total_usdc, reference_key, recipient_address, order_hash, expires_at, stores(name)')
      .eq('id', orderId)
      .maybeSingle();
    if (error) throw error;
    if (!order) return fail(404, 'Pedido no encontrado.');
    if (order.status === 'PAID') return fail(409, 'Este pedido ya está pagado.');
    if (order.status !== 'PENDING' || (order.expires_at && Date.parse(order.expires_at) <= Date.now())) {
      return fail(409, 'Este pedido venció. Vuelve a la tienda y crea uno nuevo.');
    }

    const storeName = order.stores?.name ?? 'VERTICE';
    const total = fromMicroUnits(toMicroUnits(order.total_usdc));
    const solanaPayUrl = createSolanaPayUrl({
      recipient: order.recipient_address,
      amount: total,
      reference: order.reference_key,
      memo: order.order_hash,
      label: storeName,
      message: `Orden ${order.id.slice(0, 8)}`,
    });

    const transaction = await buildTransactionRequest(createSolanaRpc(getRpcUrl()), account, solanaPayUrl);
    return Response.json(
      { transaction, message: `${storeName} · #${order.id.slice(0, 8)}` },
      { headers: CORS_HEADERS },
    );
  } catch (error) {
    if (error instanceof CreateTransferError) {
      return fail(400, TRANSFER_ERRORS[error.message] ?? 'No se pudo preparar el pago.');
    }
    console.error('[pay]', error);
    return fail(500, 'No se pudo preparar el pago. Intenta de nuevo.');
  }
}
