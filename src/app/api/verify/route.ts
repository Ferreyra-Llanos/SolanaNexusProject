import { z } from 'zod';

import { ApiError, handleApiError, jsonError, parseJsonBody } from '@/lib/api';
import { computeCustomerRef, isCustomerRefConfigured } from '@/lib/customer-ref';
import { explorerTxUrl, fromMicroUnits, getRpc, toMicroUnits, verifySolanaTransaction } from '@/lib/solana';
import { createAdminClient } from '@/lib/supabase/admin';
import type { VerifyResponse } from '@/types/api';
import type { Order } from '@/types/database';

const verifySchema = z.object({ orderId: z.uuid() });

function paidResponse(order: Order): VerifyResponse {
  return {
    status: 'PAID',
    orderId: order.id,
    orderHash: order.order_hash,
    signature: order.tx_signature!,
    explorerUrl: explorerTxUrl(order.tx_signature!),
    paidAt: order.paid_at,
  };
}

/**
 * POST /api/verify
 * Lo llama la tienda cada 3 s mientras muestra el QR. Es idempotente: una orden
 * ya PAID responde de inmediato, sin volver a consultar la blockchain.
 */
export async function POST(request: Request) {
  try {
    const { orderId } = await parseJsonBody(request, verifySchema);
    const supabase = createAdminClient();

    const { data: order, error } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
    if (error) throw error;
    if (!order) throw new ApiError(404, 'ORDER_NOT_FOUND', 'La orden no existe');

    if (order.status === 'PAID') return Response.json(paidResponse(order));
    if (order.status === 'FAILED') {
      return Response.json({ status: 'FAILED', orderId, orderHash: order.order_hash } satisfies VerifyResponse);
    }

    let result;
    try {
      result = await verifySolanaTransaction(
        getRpc(),
        order.reference_key,
        order.recipient_address,
        fromMicroUnits(toMicroUnits(order.total_usdc)),
        order.order_hash,
      );
    } catch (rpcError) {
      // Fallo de red o rate limit del RPC: el cliente simplemente reintenta.
      console.error('[verify] RPC error', rpcError);
      return jsonError(503, 'RPC_UNAVAILABLE', 'No se pudo consultar Solana, reintentando…');
    }

    // INVALID también se responde como PENDING: puede ser una transacción ajena
    // que menciona la reference mientras el pago real todavía no llega.
    if (result.status !== 'CONFIRMED') {
      if (result.status === 'INVALID') console.warn(`[verify] orden ${orderId}: ${result.reason}`);
      return Response.json({ status: 'PENDING', orderId, orderHash: order.order_hash } satisfies VerifyResponse);
    }

    // Cliente anónimo (Nivel 2). Si falta CUSTOMER_REF_SECRET o no se pudo leer
    // el pagador, el pago se confirma igual, solo sin dato de cliente.
    // La wallet del pagador no se guarda ni se escribe en logs.
    const customerRef = result.payer ? await computeCustomerRef(order.store_id, result.payer) : null;
    if (!customerRef) {
      console.warn(
        `[verify] orden ${orderId} confirmada sin cliente: ${
          isCustomerRefConfigured() ? 'no se pudo leer el pagador' : 'falta CUSTOMER_REF_SECRET'
        }`,
      );
    }

    // Atómico e idempotente: marca PAID, guarda la firma y el cliente, y descuenta stock.
    let { data: paidOrder, error: rpcError } = await supabase
      .rpc('mark_order_paid', { p_order_id: orderId, p_tx_signature: result.signature, p_customer_ref: customerRef })
      .single();

    // Base sin actualizar (schema.sql < v4): la función con p_customer_ref no existe.
    // Se confirma igual con la versión anterior para no bloquear cobros reales.
    if (rpcError?.code === 'PGRST202') {
      console.error('[verify] La base está desactualizada: ejecuta supabase/schema.sql (v4). Pago confirmado sin cliente.');
      ({ data: paidOrder, error: rpcError } = await supabase
        .rpc('mark_order_paid', { p_order_id: orderId, p_tx_signature: result.signature })
        .single());
    }
    if (rpcError) throw rpcError;
    if (!paidOrder) throw new Error('mark_order_paid no devolvió la orden');

    return Response.json(paidResponse(paidOrder));
  } catch (error) {
    return handleApiError(error, 'verify');
  }
}
