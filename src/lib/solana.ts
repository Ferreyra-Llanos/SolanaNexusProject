/**
 * Utilidades de Solana Pay para EMPRENDECHAIN.
 *
 * Usa @solana/pay 1.x, que está construido sobre @solana/kit (la versión 1.x ya
 * no depende de @solana/web3.js v1 ni de bignumber.js).
 *
 * Flujo de verificación on-chain (sin programas Anchor):
 *   1. El servidor crea una `reference` única (dirección aleatoria) por orden.
 *   2. La URL de Solana Pay pide a la wallet incluir esa reference como cuenta
 *      de solo lectura en la transferencia, y un Memo con el `order_hash`.
 *   3. Para verificar, se buscan las firmas que tocan la reference y se valida
 *      destinatario, monto, token, reference y memo.
 *
 * Este módulo no importa nada de servidor: se puede usar también en el cliente
 * (p. ej. `explorerTxUrl` o `formatUsdc`).
 */
import {
  encodeURL,
  validateTransfer,
  ValidateTransferError,
  type TransferRequestURLFields,
} from '@solana/pay';
import {
  createSolanaRpc,
  getAddressDecoder,
  isAddress,
  type Address,
  type GetSignaturesForAddressApi,
  type GetTransactionApi,
  type Rpc,
  type Signature,
} from '@solana/kit';

import { getTransferAuthority } from './solana-payer';

// -----------------------------------------------------------------------------
// Configuración
// -----------------------------------------------------------------------------

export const SOLANA_CLUSTER = 'devnet' as const;
const DEFAULT_DEVNET_RPC = 'https://api.devnet.solana.com';

/** USDC tiene 6 decimales; los precios y totales se manejan en esa precisión. */
export const USDC_DECIMALS = 6;

export type SolanaRpc = Rpc<GetSignaturesForAddressApi & GetTransactionApi>;

export function getRpcUrl(): string {
  return process.env.NEXT_PUBLIC_SOLANA_RPC_URL || DEFAULT_DEVNET_RPC;
}

/** Conexión RPC a Devnet (equivalente a `new Connection(clusterApiUrl('devnet'))`). */
export function getRpc(): SolanaRpc {
  return createSolanaRpc(getRpcUrl());
}

/**
 * Mint del token de pago. Si NEXT_PUBLIC_USDC_MINT está vacío, se cobra en SOL
 * nativo, solo para pruebas: el monto en USDC se usa tal cual como SOL, sin
 * convertir.
 */
export function getPaymentMint(): Address | undefined {
  const mint = process.env.NEXT_PUBLIC_USDC_MINT?.trim();
  if (!mint) return undefined;
  if (!isAddress(mint)) throw new Error(`NEXT_PUBLIC_USDC_MINT no es una dirección válida: ${mint}`);
  return mint;
}

export function getPaymentCurrency(): 'USDC' | 'SOL' {
  return getPaymentMint() ? 'USDC' : 'SOL';
}

export function isValidSolanaAddress(value: string): value is Address {
  return isAddress(value);
}

export function explorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${signature}?cluster=${SOLANA_CLUSTER}`;
}

export function explorerAddressUrl(address: string): string {
  return `https://explorer.solana.com/address/${address}?cluster=${SOLANA_CLUSTER}`;
}

// -----------------------------------------------------------------------------
// Montos: aritmética exacta en micro-unidades (bigint) para evitar errores de float
// -----------------------------------------------------------------------------

/** "12.5" | 12.5 -> 12500000n (micro-USDC). Rechaza más de 6 decimales. */
export function toMicroUnits(amount: string | number): bigint {
  const str = typeof amount === 'number' ? amount.toFixed(USDC_DECIMALS) : amount.trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(str);
  if (!match) throw new Error(`Monto inválido: ${amount}`);
  const [, whole, frac = ''] = match;
  if (frac.replace(/0+$/, '').length > USDC_DECIMALS) {
    throw new Error(`Monto con más de ${USDC_DECIMALS} decimales: ${amount}`);
  }
  return BigInt(whole + frac.slice(0, USDC_DECIMALS).padEnd(USDC_DECIMALS, '0'));
}

/** 12500000n -> "12.500000" (string decimal con 6 decimales fijos). */
export function fromMicroUnits(micro: bigint): string {
  const negative = micro < 0n;
  const digits = (negative ? -micro : micro).toString().padStart(USDC_DECIMALS + 1, '0');
  const whole = digits.slice(0, -USDC_DECIMALS);
  const frac = digits.slice(-USDC_DECIMALS);
  return `${negative ? '-' : ''}${whole}.${frac}`;
}

/** Formato para mostrar en UI: "12.50". */
export function formatUsdc(amount: string | number): string {
  const [whole, frac] = fromMicroUnits(toMicroUnits(amount)).split('.');
  const trimmed = frac.replace(/0+$/, '').padEnd(2, '0');
  return `${whole}.${trimmed}`;
}

// -----------------------------------------------------------------------------
// Reference y hash de la orden
// -----------------------------------------------------------------------------

/**
 * Genera una reference única (equivalente a `Keypair.generate().publicKey`).
 * La reference solo se usa como clave de búsqueda on-chain y nadie firma con
 * ella, así que bastan 32 bytes aleatorios codificados en base58.
 */
export function generateReference(): Address {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return getAddressDecoder().decode(bytes);
}

export interface OrderHashInput {
  storeId: string;
  referenceKey: string;
  recipientAddress: string;
  totalUsdc: string;
  items: ReadonlyArray<{
    product_id: string;
    name: string;
    unit_price_usdc: string;
    quantity: number;
  }>;
}

/** JSON canónico: claves ordenadas, sin espacios. Mismo input => mismo string. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`;
}

/**
 * SHA-256 determinístico (hex, 64 chars) del detalle de la orden.
 * - Los items se ordenan por product_id para que el orden del carrito no cambie el hash.
 * - Incluye la reference, así dos órdenes idénticas tienen hashes distintos.
 * - Incluye la wallet de destino: el memo on-chain también certifica a quién se pagó.
 * Usa Web Crypto (disponible en Node 20+, Edge y navegadores), de modo que el
 * comprador puede recalcularlo para auditar.
 */
export async function generateOrderHash(orderData: OrderHashInput): Promise<string> {
  const normalized = {
    storeId: orderData.storeId,
    referenceKey: orderData.referenceKey,
    recipientAddress: orderData.recipientAddress,
    totalUsdc: fromMicroUnits(toMicroUnits(orderData.totalUsdc)),
    items: [...orderData.items]
      .map((i) => ({
        product_id: i.product_id,
        name: i.name,
        unit_price_usdc: fromMicroUnits(toMicroUnits(i.unit_price_usdc)),
        quantity: i.quantity,
      }))
      .sort((a, b) => (a.product_id < b.product_id ? -1 : a.product_id > b.product_id ? 1 : 0)),
  };

  const data = new TextEncoder().encode(canonicalJson(normalized));
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

// -----------------------------------------------------------------------------
// URL de Solana Pay
// -----------------------------------------------------------------------------

export interface CreateSolanaPayUrlParams {
  recipient: string;
  /** Monto decimal en unidades del token (p. ej. "12.50"). */
  amount: string;
  reference: string;
  memo: string;
  label?: string;
  message?: string;
}

/** Construye la URL `solana:` de un transfer request (SOL o USDC según env). */
export function createSolanaPayUrl({
  recipient,
  amount,
  reference,
  memo,
  label,
  message,
}: CreateSolanaPayUrlParams): string {
  if (!isAddress(recipient)) throw new Error('Dirección de destino inválida');
  if (!isAddress(reference)) throw new Error('Reference inválida');

  const fields: TransferRequestURLFields = {
    recipient,
    amount: Number(fromMicroUnits(toMicroUnits(amount))),
    reference,
    memo,
    label,
    message,
  };
  const splToken = getPaymentMint();
  if (splToken) fields.splToken = splToken;

  return encodeURL(fields).toString();
}

// -----------------------------------------------------------------------------
// Verificación on-chain
// -----------------------------------------------------------------------------

export type VerificationResult =
  | { status: 'PENDING' }
  /** `payer`: la wallet que autorizó el pago (ver solana-payer.ts); null si no se pudo leer. */
  | { status: 'CONFIRMED'; signature: Signature; payer: Address | null }
  | { status: 'INVALID'; reason: string };

/**
 * Verifica en Devnet que exista una transacción confirmada que:
 *   - incluya `reference` como cuenta,
 *   - transfiera al menos `expectedAmount` a `expectedRecipient` (SOL o el mint USDC),
 *   - lleve inmediatamente antes de la transferencia un Memo igual a `expectedMemo` (el order_hash).
 *
 * Revisa todas las firmas que tocan la reference, de la más antigua a la más
 * nueva, en lugar de solo la más antigua como hace `findReference`. Cualquiera
 * puede enviar una transacción basura que mencione una reference pública; si
 * solo se mirara la más antigua, esa orden no se podría confirmar nunca.
 */
export async function verifySolanaTransaction(
  rpc: SolanaRpc,
  reference: string,
  expectedRecipient: string,
  expectedAmount: string,
  expectedMemo: string,
): Promise<VerificationResult> {
  if (!isAddress(reference) || !isAddress(expectedRecipient)) {
    return { status: 'INVALID', reason: 'Dirección inválida' };
  }

  const signatures = await rpc
    .getSignaturesForAddress(reference, { commitment: 'confirmed', limit: 25 })
    .send();

  // getSignaturesForAddress devuelve de la más nueva a la más antigua.
  const candidates = signatures.filter((s) => s.err === null).reverse();
  if (candidates.length === 0) return { status: 'PENDING' };

  const splToken = getPaymentMint();
  const amount = Number(fromMicroUnits(toMicroUnits(expectedAmount)));
  let lastReason = 'Transacción no válida';

  for (const { signature } of candidates) {
    try {
      const response = await validateTransfer(
        rpc,
        signature,
        { recipient: expectedRecipient, amount, splToken, reference, memo: expectedMemo },
        { commitment: 'confirmed' },
      );
      return { status: 'CONFIRMED', signature, payer: getTransferAuthority(response) };
    } catch (error) {
      if (error instanceof ValidateTransferError) {
        lastReason = error.message;
        continue;
      }
      throw error; // error de red/RPC: que lo maneje quien llama (reintentar)
    }
  }

  return { status: 'INVALID', reason: lastReason };
}
