import 'server-only';

import type { UIMessage } from 'ai';

/**
 * Protecciones de Nex para que no salgan datos sensibles hacia el proveedor de IA.
 *
 * 1. `redactSensitive`: antes de enviar un mensaje, reemplaza claves, tokens,
 *    claves privadas, emails y números de tarjeta por un marcador.
 * 2. `sanitizeChatMessages`: limpia el historial que manda el navegador.
 * 3. `checkRateLimit`: límite de preguntas por usuario o IP (evita abuso y costos).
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

/**
 * Deja solo el texto de cada mensaje (descarta partes de herramientas que podría
 * falsificar el cliente), recorta mensajes largos, oculta datos sensibles y
 * conserva solo los últimos `maxMessages`.
 */
export function sanitizeChatMessages(messages: UIMessage[], maxMessages = 20, maxChars = 1000): UIMessage[] {
  return messages
    .filter((m) => m.role === 'user' || m.role === 'assistant')
    .map((m) => ({
      ...m,
      parts: m.parts
        .filter((p) => p.type === 'text')
        .map((p) => ({ ...p, text: redactSensitive(p.text.slice(0, maxChars)) })),
    }))
    .filter((m) => m.parts.length > 0)
    .slice(-maxMessages);
}

/**
 * Hasta `limit` peticiones por clave (usuario o IP) en una ventana de `windowMs`.
 * Cada `bucket` (p. ej. "owner", "public") tiene su propio contador.
 */
const buckets = new Map<string, Map<string, number[]>>();

export function checkRateLimit(
  key: string,
  { bucket = 'owner', limit = 20, windowMs = 10 * 60 * 1000 } = {},
  now = Date.now(),
): { ok: true } | { ok: false; retryAfterSec: number } {
  let hits = buckets.get(bucket);
  if (!hits) buckets.set(bucket, (hits = new Map()));
  const windowStart = now - windowMs;
  const recent = (hits.get(key) ?? []).filter((t) => t > windowStart);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return { ok: false, retryAfterSec: Math.ceil((recent[0] + windowMs - now) / 1000) };
  }
  recent.push(now);
  hits.set(key, recent);
  // Evita que el mapa crezca sin límite con muchas IPs distintas.
  if (hits.size > 10_000) {
    for (const [k, times] of hits) if (times.every((t) => t <= windowStart)) hits.delete(k);
  }
  return { ok: true };
}

/** IP del cliente según los encabezados del proxy (o "unknown" en local). */
export function clientIp(request: Request): string {
  const realIp = request.headers.get('x-real-ip')?.trim();
  const forwarded = request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim();
  return realIp || forwarded || 'unknown';
}
