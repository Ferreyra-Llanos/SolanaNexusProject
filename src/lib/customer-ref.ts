import 'server-only';

/**
 * Identificador anónimo de cliente por tienda (Nivel 2 de estadísticas).
 *
 * customer_ref = HMAC-SHA256(CUSTOMER_REF_SECRET, "<storeId>:<wallet>") en hex.
 *  - La misma wallet en la misma tienda da siempre el mismo valor, así que se
 *    pueden contar clientes únicos y recurrentes.
 *  - No se puede obtener la wallet a partir del valor.
 *  - En otra tienda da un valor distinto: no se puede cruzar a una persona
 *    entre tiendas.
 * La dirección de la wallet nunca se guarda ni se escribe en los logs.
 *
 * IMPORTANTE: CUSTOMER_REF_SECRET no debe cambiar nunca en una base con datos.
 * Si cambia, los clientes nuevos dejan de coincidir con los anteriores.
 */

const MIN_SECRET_LENGTH = 32;

let cachedKey: { secret: string; key: Promise<CryptoKey> } | null = null;

function getKey(): Promise<CryptoKey> | null {
  const secret = process.env.CUSTOMER_REF_SECRET?.trim();
  if (!secret || secret.length < MIN_SECRET_LENGTH) return null;
  if (cachedKey?.secret !== secret) {
    cachedKey = {
      secret,
      key: crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
        'sign',
      ]),
    };
  }
  return cachedKey.key;
}

/** true si CUSTOMER_REF_SECRET está configurado (y es suficientemente largo). */
export function isCustomerRefConfigured(): boolean {
  return getKey() !== null;
}

/**
 * Huella anónima del cliente para esa tienda, o null si falta la clave secreta
 * (en ese caso el pago se confirma igual, solo sin dato de cliente).
 */
export async function computeCustomerRef(storeId: string, wallet: string): Promise<string | null> {
  const key = getKey();
  if (!key) return null;
  const signature = await crypto.subtle.sign('HMAC', await key, new TextEncoder().encode(`${storeId}:${wallet}`));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, '0')).join('');
}
