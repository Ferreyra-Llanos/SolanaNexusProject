import { z } from 'zod';

import { clientIp } from '@/lib/ai-privacy';
import { handleApiError, jsonError, parseJsonBody } from '@/lib/api';
import { isCustomerRefConfigured } from '@/lib/customer-ref';
import { checkPersistentRateLimit } from '@/lib/rate-limit';
import { getPurchasesForWallet, verifyPurchasesSignature, type Purchase } from '@/lib/purchases';
import { createAdminClient } from '@/lib/supabase/admin';

const bodySchema = z.object({
  address: z.string().min(32).max(44),
  issuedAt: z.string().max(40),
  signature: z.string().max(200), // base64 de 64 bytes
});

/** Cada búsqueda calcula una huella por tienda: se limita por IP. */
const RATE_LIMIT = { bucket: 'purchases', limit: 20, windowMs: 10 * 60 * 1000 } as const;

export interface PurchasesResponse {
  purchases: Purchase[];
}

/**
 * POST /api/mis-compras
 * Recibe la wallet, la fecha y la firma del mensaje de purchases-message.ts.
 * Si la firma es válida, devuelve las compras pagadas de esa wallet.
 */
export async function POST(request: Request) {
  try {
    let limit;
    try {
      limit = await checkPersistentRateLimit(clientIp(request), RATE_LIMIT);
    } catch (error) {
      console.error('[mis-compras] rate limit unavailable', error);
      return jsonError(503, 'RATE_LIMIT_UNAVAILABLE', 'Esta función está temporalmente fuera de servicio. Intenta de nuevo.');
    }
    if (!limit.ok) {
      return jsonError(429, 'RATE_LIMITED', `Demasiadas consultas seguidas. Prueba de nuevo en ${limit.retryAfterSec} s.`);
    }
    if (!isCustomerRefConfigured()) {
      return jsonError(503, 'NOT_CONFIGURED', 'Esta función todavía no está disponible.');
    }

    const { address, issuedAt, signature } = await parseJsonBody(request, bodySchema);
    const host = request.headers.get('host') ?? '';

    const valid = await verifyPurchasesSignature({ address, host, issuedAt, signatureBase64: signature });
    if (!valid) {
      return jsonError(401, 'INVALID_SIGNATURE', 'No se pudo comprobar la firma. Vuelve a intentarlo.');
    }

    const purchases = await getPurchasesForWallet(createAdminClient(), address);
    return Response.json({ purchases } satisfies PurchasesResponse);
  } catch (error) {
    return handleApiError(error, 'mis-compras');
  }
}
