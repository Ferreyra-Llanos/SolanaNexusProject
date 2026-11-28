/**
 * Identifica quién pagó una transacción de Solana Pay ya validada.
 *
 * "Quién pagó" = la cuenta que AUTORIZÓ la transferencia (el dueño de los
 * fondos), no la que pagó la comisión de red: algunas wallets usan un tercero
 * que paga las comisiones, y entonces esas dos cuentas no coinciden.
 *  - SOL:  `source` de la instrucción TransferSol.
 *  - SPL (USDC): `authority` de Transfer / TransferChecked (el dueño de la
 *    cuenta de tokens de origen).
 *
 * Solana Pay exige que la transferencia sea la ÚLTIMA instrucción
 * (`validateTransfer` ya lo comprobó), así que se lee esa.
 */
import {
  decompileTransactionMessage,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
  type AccountMeta,
  type Address,
  type Base64EncodedDataResponse,
  type GetTransactionApi,
  type Instruction,
  type InstructionWithAccounts,
  type InstructionWithData,
  type ReadonlyUint8Array,
  type Rpc,
  type Signature,
} from '@solana/kit';
import {
  identifySystemInstruction,
  parseTransferSolInstruction,
  SYSTEM_PROGRAM_ADDRESS,
  SystemInstruction,
} from '@solana-program/system';
import {
  identifyTokenInstruction,
  parseTransferCheckedInstruction,
  parseTransferInstruction,
  TOKEN_PROGRAM_ADDRESS,
  TokenInstruction,
} from '@solana-program/token';

const TOKEN_2022_PROGRAM_ADDRESS = 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb';

type FullInstruction = Instruction &
  InstructionWithAccounts<readonly AccountMeta[]> &
  InstructionWithData<ReadonlyUint8Array>;

/** Pagador a partir de la respuesta base64 de `getTransaction`; null si no es una transferencia reconocible. */
export function getTransferAuthority(response: { transaction: Base64EncodedDataResponse }): Address | null {
  try {
    const [base64] = response.transaction;
    const transaction = getTransactionDecoder().decode(getBase64Encoder().encode(base64));
    const compiled = getCompiledTransactionMessageDecoder().decode(transaction.messageBytes);
    const instruction = decompileTransactionMessage(compiled).instructions.at(-1);
    if (!instruction?.accounts || !instruction.data) return null;
    const ix = instruction as FullInstruction;

    if (ix.programAddress === SYSTEM_PROGRAM_ADDRESS) {
      if (identifySystemInstruction(ix) !== SystemInstruction.TransferSol) return null;
      return parseTransferSolInstruction(ix).accounts.source.address;
    }

    if (ix.programAddress === TOKEN_PROGRAM_ADDRESS || ix.programAddress === TOKEN_2022_PROGRAM_ADDRESS) {
      switch (identifyTokenInstruction(ix)) {
        case TokenInstruction.TransferChecked:
          return parseTransferCheckedInstruction(ix).accounts.authority.address;
        case TokenInstruction.Transfer:
          return parseTransferInstruction(ix).accounts.authority.address;
        default:
          return null;
      }
    }
    return null;
  } catch {
    // Transacción con formato inesperado (p. ej. tablas de direcciones): sin pagador.
    return null;
  }
}

/**
 * Busca la transacción por firma y devuelve su pagador. Para completar ventas
 * viejas que ya fueron validadas al confirmarse (scripts/backfill-customers.mts).
 * null si no existe, falló on-chain o no es una transferencia reconocible.
 */
export async function fetchTransferAuthority(
  rpc: Rpc<GetTransactionApi>,
  signature: Signature,
): Promise<Address | null> {
  const response = await rpc
    .getTransaction(signature, { commitment: 'confirmed', maxSupportedTransactionVersion: 0, encoding: 'base64' })
    .send();
  if (!response || response.meta?.err) return null;
  return getTransferAuthority(response);
}
