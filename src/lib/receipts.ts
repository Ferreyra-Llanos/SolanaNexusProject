import 'server-only';

import { createHash } from 'node:crypto';

import {
  AccountRole,
  appendTransactionMessageInstruction,
  createKeyPairSignerFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getAddressEncoder,
  getBase58Encoder,
  getBase64EncodedWireTransaction,
  getProgramDerivedAddress,
  getSignatureFromTransaction,
  isAddress,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
  type Signature,
} from '@solana/kit';

import { getRpcUrl } from './solana';

/**
 * Cliente del programa on-chain `emprendechain_receipts` (Rust/Anchor,
 * código en anchor/programs/emprendechain_receipts).
 *
 * Después de que /api/verify confirma un pago, el servidor registra un recibo
 * inmutable en una PDA ["receipt", order_hash]. Solo la autoridad configurada en
 * el programa (RECEIPTS_AUTHORITY_SECRET) puede registrar recibos.
 *
 * Variables de entorno (solo servidor):
 *  - RECEIPTS_PROGRAM_ID: dirección del programa desplegado.
 *  - RECEIPTS_AUTHORITY_SECRET: clave secreta de la autoridad, como arreglo JSON
 *    de 64 bytes (formato de Solana CLI). Necesita un poco de SOL de Devnet para
 *    pagar el alquiler de cada recibo (~0,0015 SOL).
 */

export const SYSTEM_PROGRAM_ADDRESS = '11111111111111111111111111111111' as Address;

/** Discriminador de Anchor: primeros 8 bytes de sha256("global:<instrucción>"). */
export function anchorDiscriminator(instruction: string): Uint8Array {
  return new Uint8Array(createHash('sha256').update(`global:${instruction}`).digest().subarray(0, 8));
}

export function getReceiptsProgramId(): Address | null {
  const id = process.env.RECEIPTS_PROGRAM_ID?.trim();
  if (!id) return null;
  if (!isAddress(id)) throw new Error(`RECEIPTS_PROGRAM_ID no es una dirección válida: ${id}`);
  return id;
}

export function isReceiptsConfigured(): boolean {
  return Boolean(process.env.RECEIPTS_PROGRAM_ID?.trim() && process.env.RECEIPTS_AUTHORITY_SECRET?.trim());
}

export async function getReceiptsAuthority(): Promise<KeyPairSigner> {
  const raw = process.env.RECEIPTS_AUTHORITY_SECRET?.trim();
  if (!raw) throw new Error('Falta RECEIPTS_AUTHORITY_SECRET');
  let bytes: number[];
  try {
    bytes = JSON.parse(raw) as number[];
  } catch {
    throw new Error('RECEIPTS_AUTHORITY_SECRET debe ser un arreglo JSON de 64 números');
  }
  if (!Array.isArray(bytes) || bytes.length !== 64) {
    throw new Error('RECEIPTS_AUTHORITY_SECRET debe tener 64 bytes');
  }
  return createKeyPairSignerFromBytes(new Uint8Array(bytes));
}

export async function getConfigAddress(programId: Address): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: programId,
    seeds: [new TextEncoder().encode('config')],
  });
  return pda;
}

export async function getReceiptAddress(programId: Address, orderHashHex: string): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({
    programAddress: programId,
    seeds: [new TextEncoder().encode('receipt'), hexToBytes(orderHashHex)],
  });
  return pda;
}

function hexToBytes(hex: string): Uint8Array {
  if (!/^[0-9a-f]{64}$/.test(hex)) throw new Error('order_hash debe ser SHA-256 en hex (64 caracteres)');
  return new Uint8Array(Buffer.from(hex, 'hex'));
}

function u64Le(value: bigint): Uint8Array {
  if (value <= 0n || value > 0xffffffffffffffffn) throw new Error('Monto fuera de rango para u64');
  const out = new Uint8Array(8);
  new DataView(out.buffer).setBigUint64(0, value, true);
  return out;
}

export interface RegisterReceiptInput {
  orderHash: string;
  storeWallet: Address;
  /** Mint del token cobrado; undefined si se cobró en SOL. */
  mint?: Address;
  /** Monto en unidades mínimas (micro-USDC o lamports). */
  amount: bigint;
  paymentSignature: string;
}

/** Arma la instrucción `register_receipt` (codificación Borsh de Anchor). */
export async function buildRegisterReceiptInstruction(
  programId: Address,
  authority: Address,
  input: RegisterReceiptInput,
): Promise<{ instruction: Instruction; receiptAddress: Address }> {
  const addressEncoder = getAddressEncoder();
  const signatureBytes = getBase58Encoder().encode(input.paymentSignature);
  if (signatureBytes.length !== 64) throw new Error('La firma del pago no es válida');

  const data = new Uint8Array(8 + 32 + 32 + 32 + 8 + 64);
  let offset = 0;
  const put = (bytes: Uint8Array | ArrayLike<number>) => {
    data.set(bytes, offset);
    offset += bytes.length;
  };
  put(anchorDiscriminator('register_receipt'));
  put(hexToBytes(input.orderHash));
  put(addressEncoder.encode(input.storeWallet));
  put(input.mint ? addressEncoder.encode(input.mint) : new Uint8Array(32)); // Pubkey::default() = SOL
  put(u64Le(input.amount));
  put(signatureBytes);

  const [configAddress, receiptAddress] = await Promise.all([
    getConfigAddress(programId),
    getReceiptAddress(programId, input.orderHash),
  ]);

  return {
    receiptAddress,
    instruction: {
      programAddress: programId,
      accounts: [
        { address: configAddress, role: AccountRole.WRITABLE },
        { address: receiptAddress, role: AccountRole.WRITABLE },
        { address: authority, role: AccountRole.WRITABLE_SIGNER },
        { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
      ],
      data,
    },
  };
}

/** Firma, envía y espera confirmación de una instrucción pagada por `signer`. */
export async function sendInstruction(signer: KeyPairSigner, instruction: Instruction): Promise<Signature> {
  const rpc = createSolanaRpc(getRpcUrl());
  const { value: latestBlockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();

  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(signer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latestBlockhash, m),
    (m) => appendTransactionMessageInstruction(instruction, m),
  );
  const transaction = await signTransactionMessageWithSigners(message);
  const signature = getSignatureFromTransaction(transaction);

  await rpc
    .sendTransaction(getBase64EncodedWireTransaction(transaction), { encoding: 'base64', preflightCommitment: 'confirmed' })
    .send();

  // Espera la confirmación (hasta ~30 s).
  for (let i = 0; i < 30; i++) {
    const { value } = await rpc.getSignatureStatuses([signature]).send();
    const status = value[0];
    if (status?.err) throw new Error(`La transacción falló: ${JSON.stringify(status.err)}`);
    if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') return signature;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Sin confirmación para ${signature}`);
}

export type RegisterReceiptResult =
  | { status: 'REGISTERED'; receiptAddress: Address; signature: Signature }
  | { status: 'ALREADY_REGISTERED'; receiptAddress: Address };

/**
 * Registra el recibo on-chain. Idempotente: si la PDA del recibo ya existe
 * (por ejemplo, otra llamada de /api/verify ya lo registró), no hace nada.
 */
export async function registerReceipt(input: RegisterReceiptInput): Promise<RegisterReceiptResult> {
  const programId = getReceiptsProgramId();
  if (!programId) throw new Error('Falta RECEIPTS_PROGRAM_ID');
  const authority = await getReceiptsAuthority();

  const { instruction, receiptAddress } = await buildRegisterReceiptInstruction(programId, authority.address, input);

  const rpc = createSolanaRpc(getRpcUrl());
  const existing = await rpc.getAccountInfo(receiptAddress, { encoding: 'base64', commitment: 'confirmed' }).send();
  if (existing.value) return { status: 'ALREADY_REGISTERED', receiptAddress };

  try {
    const signature = await sendInstruction(authority, instruction);
    return { status: 'REGISTERED', receiptAddress, signature };
  } catch (error) {
    // Carrera con otra llamada simultánea: si el recibo ya quedó creado, está bien.
    const after = await rpc.getAccountInfo(receiptAddress, { encoding: 'base64', commitment: 'confirmed' }).send();
    if (after.value) return { status: 'ALREADY_REGISTERED', receiptAddress };
    throw error;
  }
}

