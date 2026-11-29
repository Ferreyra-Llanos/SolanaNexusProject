import 'server-only';

import { createAdminClient } from '@/lib/supabase/admin';

/**
 * Libera el stock de las órdenes PENDING vencidas y las marca FAILED.
 * Se ejecuta antes de leer órdenes (panel, Nex, comprobante) además de en
 * checkout y verify, para que ninguna vista muestre reservas ya vencidas
 * como pendientes. Un pago que llegue tarde se sigue confirmando en /api/verify.
 */
export async function expireStalePendingOrders(orderId: string | null = null): Promise<void> {
  const { error } = await createAdminClient().rpc('expire_pending_orders', { p_order_id: orderId });
  if (error) throw error;
}
