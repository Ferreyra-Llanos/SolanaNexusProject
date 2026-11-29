import 'server-only';

import { wordlist as bip39English } from '@scure/bip39/wordlists/english.js';
import type { UIMessage } from 'ai';

/**
 * Protecciones de Nex para que no salgan datos sensibles hacia el proveedor de IA.
 *
 * 1. `redactSensitive`: antes de enviar un mensaje, reemplaza claves, tokens,
 *    claves privadas, frases de recuperación, contraseñas, emails y números de
 *    tarjeta por un marcador.
 * 2. `sanitizeChatMessages`: limpia el historial que manda el navegador.
 * 3. `sanitizeCatalogText`: quita contactos y enlaces externos del texto de los
 *    vendedores que lee Nex (evita phishing a través del asistente).
 * 4. `checkRateLimit`: límite en memoria (legado). Las rutas usan el límite
 *    persistente de `src/lib/rate-limit.ts`.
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

/**
 * Frase de recuperación (seed) de una wallet: 12 o más palabras seguidas de la
 * lista oficial BIP39 (la que usan Phantom, Solflare y casi todas las wallets).
 * Se admiten listas numeradas ("1. abandon 2. ability…") y separadores comunes.
 */
const BIP39_WORDS = new Set(bip39English);
const SEED_MIN_WORDS = 12;
const SEED_SEPARATOR = /^[\s,.;:)\-\d]*$/;
const SEED_REDACTED = '[frase de recuperación oculta]';

function redactSeedPhrases(text: string): string {
  const words = [...text.matchAll(/[A-Za-z]+/g)];
  const ranges: [number, number][] = [];
  let runStart = -1;
  for (let i = 0; i <= words.length; i++) {
    const word = words[i];
    const continues =
      word !== undefined &&
      BIP39_WORDS.has(word[0].toLowerCase()) &&
      (runStart === -1 ||
        SEED_SEPARATOR.test(text.slice(words[i - 1].index + words[i - 1][0].length, word.index)));
    if (continues) {
      if (runStart === -1) runStart = i;
      continue;
    }
    if (runStart !== -1 && i - runStart >= SEED_MIN_WORDS) {
      const last = words[i - 1];
      ranges.push([words[runStart].index, last.index + last[0].length]);
    }
    // La palabra actual puede iniciar una nueva secuencia.
    runStart = word !== undefined && BIP39_WORDS.has(word[0].toLowerCase()) ? i : -1;
  }
  let out = text;
  for (const [start, end] of ranges.reverse()) out = `${out.slice(0, start)}${SEED_REDACTED}${out.slice(end)}`;
  return out;
}

/** "mi contraseña es X", "password: X", "pin=1234"… Se conserva la etiqueta y se oculta el valor. */
const PASSWORD_VALUE =
  /\b((?:mi\s+)?(?:contraseña|contrasena|password|passwd|pass|pin|clave(?:\s+secreta)?)\s*(?:es|era|:|=)\s*)(\S+)/giu;

export function redactSensitive(text: string): string {
  let out = redactSeedPhrases(text);
  out = out.replace(PASSWORD_VALUE, (_m, label: string) => `${label}${REDACTED}`);
  for (const pattern of SENSITIVE_PATTERNS) out = out.replace(pattern, REDACTED);
  return out;
}

const CONTACT_REDACTED = '[contacto oculto]';

/** Datos de contacto y enlaces externos que un vendedor podría usar para desviar compras (phishing). */
const CONTACT_PATTERNS: RegExp[] = [
  /\b(?:https?:\/\/|www\.)\S+/giu, // URLs
  /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/gu, // emails
  /\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|app|xyz|me|link|ly|co|shop|store|site|online|info|biz|gg|tk|ar|mx|cl|uy|pe|br|es|wa\.me|t\.me)(?:\.[a-z]{2})?(?:\/\S*)?(?![\p{L}\p{N}])/giu, // dominios sueltos
  /(?<![\p{L}\p{N}])@[a-z0-9_.]{3,30}/giu, // usuarios de redes (@tienda)
];
/** Teléfonos: secuencias con 8 o más dígitos (con +, espacios, guiones o paréntesis). */
const PHONE = /\+?\(?\d[\d\s().-]{6,}\d/g;

/**
 * Limpia texto escrito por vendedores (nombres y descripciones) antes de
 * dárselo a Nex: quita enlaces externos, emails, teléfonos y usuarios de
 * redes, para que Nex no pueda repetirlos y desviar al comprador a pagar
 * fuera de VERTICE. También oculta datos sensibles.
 */
export function sanitizeCatalogText(text: string): string {
  let out = redactSensitive(text);
  for (const pattern of CONTACT_PATTERNS) out = out.replace(pattern, CONTACT_REDACTED);
  out = out.replace(PHONE, (m) => ((m.match(/\d/g)?.length ?? 0) >= 8 ? CONTACT_REDACTED : m));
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
