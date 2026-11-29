import 'server-only';

import { createHmac } from 'node:crypto';

import { createAdminClient } from '@/lib/supabase/admin';

export interface PersistentRateLimitOptions {
  bucket: 'owner' | 'public' | 'purchases' | 'checkout';
  limit: number;
  windowMs: number;
}

export type RateLimitResult = { ok: true } | { ok: false; retryAfterSec: number };

/**
 * Persiste ventanas de rate limit en Supabase para que el límite funcione igual
 * en varias instancias. La clave original nunca se almacena: solo su HMAC.
 */
export async function checkPersistentRateLimit(
  key: string,
  { bucket, limit, windowMs }: PersistentRateLimitOptions,
): Promise<RateLimitResult> {
  const secret = process.env.CUSTOMER_REF_SECRET?.trim();
  if (!secret || secret.length < 32) throw new Error('CUSTOMER_REF_SECRET no está configurado para rate limiting');

  const keyHash = createHmac('sha256', secret).update(`${bucket}:${key}`).digest('hex');
  const { data, error } = await createAdminClient().rpc('consume_rate_limit', {
    p_bucket: bucket,
    p_key_hash: keyHash,
    p_limit: limit,
    p_window_seconds: Math.max(1, Math.ceil(windowMs / 1000)),
  });
  if (error) throw error;

  const result = Array.isArray(data) ? data[0] : data;
  if (!result || typeof result.allowed !== 'boolean') throw new Error('Respuesta inválida de consume_rate_limit');
  return result.allowed ? { ok: true } : { ok: false, retryAfterSec: result.retry_after_sec };
}
