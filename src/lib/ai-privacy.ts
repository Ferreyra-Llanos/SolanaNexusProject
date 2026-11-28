import 'server-only';

/**
 * Protecciones de Nex para que no salgan datos sensibles hacia el proveedor de IA.
 *
 * 1. `redactSensitive`: antes de enviar un mensaje, reemplaza claves, tokens,
 *    claves privadas, emails y números de tarjeta por un marcador.
 * 2. `checkRateLimit`: límite de preguntas por usuario (evita abuso y costos).
 *    Es en memoria: alcanza para el MVP con un solo servidor. En producción con
 *    varias instancias conviene moverlo a Supabase o a un servicio como Upstash.
 */

const REDACTED = '[dato oculto]';

const SENSITIVE_PATTERNS: RegExp[] = [
  /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, // claves de Supabase
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, // JWT
  /\b(?:sk|pk|rk|gsk|xai|AIza)[-_][A-Za-z0-9_-]{16,}/g, // claves de APIs (OpenAI, Groq, Stripe, Google...)
  /\bAIza[A-Za-z0-9_-]{30,}/g, // clave de Google
  /\[\s*(?:\d{1,3}\s*,\s*){31,}\d{1,3}\s*\]/g, // clave privada en formato arreglo de bytes
  /\b[1-9A-HJ-NP-Za-km-z]{64,90}\b/g, // clave privada Solana en base58 (más larga que una dirección)
  /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, // emails
  /\b(?:\d[ -]?){13,19}\b/g, // números de tarjeta
];

export function redactSensitive(text: string): string {
  let out = text;
  for (const pattern of SENSITIVE_PATTERNS) out = out.replace(pattern, REDACTED);
  return out;
}

/** Hasta `limit` peticiones por usuario en una ventana de `windowMs`. */
const RATE_LIMIT = { limit: 20, windowMs: 10 * 60 * 1000 };
const hits = new Map<string, number[]>();

export function checkRateLimit(userId: string, now = Date.now()): { ok: true } | { ok: false; retryAfterSec: number } {
  const windowStart = now - RATE_LIMIT.windowMs;
  const recent = (hits.get(userId) ?? []).filter((t) => t > windowStart);
  if (recent.length >= RATE_LIMIT.limit) {
    hits.set(userId, recent);
    return { ok: false, retryAfterSec: Math.ceil((recent[0] + RATE_LIMIT.windowMs - now) / 1000) };
  }
  recent.push(now);
  hits.set(userId, recent);
  return { ok: true };
}
