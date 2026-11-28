/**
 * Detecta pagos "sueltos": una transferencia del monto exacto a la billetera de
 * la tienda, hecha después de crear la orden, pero SIN la `reference` de la
 * orden (y por lo tanto sin forma de demostrar que corresponde a ese pedido).
 *
 * Pasa cuando el comprador usa "Enviar" en su wallet (pegando la dirección o
 * escaneando el QR desde esa pantalla): la wallet manda solo dirección y monto y
 * descarta memo y reference. Esa transferencia NO confirma la orden (sería
 * inseguro: cualquier pago del mismo monto contaría), pero sí se le puede avisar
 * al comprador qué pasó en vez de dejarlo esperando.
 */
import {
  type Address,
  type GetSignaturesForAddressApi,
  type GetTransactionApi,
  type Rpc,
  type Signature,
} from '@solana/kit';
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token';

import { toMicroUnits } from './solana';
import { decodeInstructions, parseTransfer } from './solana-payer';

const MAX_SIGNATURES = 20;

export interface UnlinkedTransferQuery {
  /** Billetera de la tienda (orders.recipient_address). */
  recipient: Address;
  /** Monto de la orden en la moneda de pago, p. ej. "0.1". */
  amount: string;
  /** Mint de USDC; undefined = cobro en SOL. */
  mint?: Address;
  /** La reference de la orden: una transferencia que la incluye no es "suelta". */
  reference: Address;
  /** Solo cuentan transferencias posteriores a la creación de la orden. */
  since: Date;
}

/** Monto esperado en unidades base: lamports (SOL, 9 decimales) o micro-USDC (6). */
function expectedBaseUnits(amount: string, mint?: Address): bigint {
  const micro = toMicroUnits(amount);
  return mint ? micro : micro * 1000n;
}

/**
 * Devuelve la firma de una transferencia suelta que coincide con la orden, o null.
 * Solo lectura: no modifica nada.
 */
export async function findUnlinkedTransfer(
  rpc: Rpc<GetSignaturesForAddressApi & GetTransactionApi>,
  { recipient, amount, mint, reference, since }: UnlinkedTransferQuery,
): Promise<Signature | null> {
  // En USDC el dinero entra a la cuenta de tokens (ATA) de la tienda, no a su wallet.
  const destination = mint
    ? (await findAssociatedTokenPda({ owner: recipient, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0]
    : recipient;
  const expected = expectedBaseUnits(amount, mint);
  const sinceSec = BigInt(Math.floor(since.getTime() / 1000));

  const signatures = await rpc
    .getSignaturesForAddress(destination, { commitment: 'confirmed', limit: MAX_SIGNATURES })
    .send();

  for (const s of signatures) {
    if (s.err !== null) continue;
    if (s.blockTime === null || BigInt(s.blockTime) < sinceSec) continue;

    const response = await rpc
      .getTransaction(s.signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0, encoding: 'base64' })
      .send();
    if (!response || response.meta?.err) continue;

    const transfers = (decodeInstructions(response) ?? []).map(parseTransfer).filter((t) => t !== null);
    const match = transfers.some(
      (t) =>
        t.kind === (mint ? 'token' : 'sol') &&
        t.destination === destination &&
        t.amount === expected &&
        !t.accounts.includes(reference),
    );
    if (match) return s.signature;
  }
  return null;
}
