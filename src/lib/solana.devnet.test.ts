/**
 * Prueba de integración con pagos REALES en Solana Devnet (sin Supabase).
 * Ejecutar con: npm run test:devnet
 *
 * Usa una billetera de prueba guardada en `.devnet-payer.json` (ignorada por git).
 * La primera vez se crea sola e intenta pedir SOL al faucet de Devnet; si el
 * faucet está saturado, la prueba indica la dirección para cargarla a mano en
 * https://faucet.solana.com (Devnet). Cada ejecución gasta ~0.003 SOL de prueba.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { createTransfer } from '@solana/pay';
import {
  airdropFactory,
  appendTransactionMessageInstructions,
  assertIsTransactionWithBlockhashLifetime,
  createKeyPairSignerFromPrivateKeyBytes,
  createSolanaRpc,
  createSolanaRpcSubscriptions,
  createTransactionMessage,
  devnet,
  getSignatureFromTransaction,
  lamports,
  pipe,
  sendAndConfirmTransactionFactory,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type KeyPairSigner,
} from '@solana/kit';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createSolanaPayUrl, generateOrderHash, generateReference, verifySolanaTransaction } from './solana';
import { buildPaymentMessage } from './solana-pay-tx';

const RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL || 'https://api.devnet.solana.com';
const WS_URL = RPC_URL.replace(/^http/, 'ws');
const PAYER_FILE = resolve(process.cwd(), '.devnet-payer.json');
const MIN_BALANCE = 10_000_000n; // 0.01 SOL
const AMOUNT = '0.001'; // supera el mínimo de renta de una cuenta nueva (~0.00089 SOL)

const rpc = createSolanaRpc(devnet(RPC_URL));
const rpcSubscriptions = createSolanaRpcSubscriptions(devnet(WS_URL));
const sendAndConfirm = sendAndConfirmTransactionFactory({ rpc, rpcSubscriptions });

async function loadPayer(): Promise<KeyPairSigner> {
  let seed: Uint8Array;
  if (existsSync(PAYER_FILE)) {
    seed = Uint8Array.from(JSON.parse(readFileSync(PAYER_FILE, 'utf8')) as number[]);
  } else {
    seed = crypto.getRandomValues(new Uint8Array(32));
    writeFileSync(PAYER_FILE, JSON.stringify([...seed]));
  }
  return createKeyPairSignerFromPrivateKeyBytes(seed);
}

async function ensureFunded(payer: KeyPairSigner) {
  const { value: balance } = await rpc.getBalance(payer.address).send();
  if (balance >= MIN_BALANCE) return;
  try {
    await airdropFactory({ rpc, rpcSubscriptions })({
      recipientAddress: payer.address,
      lamports: lamports(1_000_000_000n),
      commitment: 'confirmed',
    });
  } catch (error) {
    throw new Error(
      `La billetera de prueba no tiene SOL y el faucet automático falló (${(error as Error).message}).\n` +
        `Cárgala en https://faucet.solana.com (red Devnet) con esta dirección y vuelve a ejecutar:\n  ${payer.address}`,
    );
  }
}

/** Envía un pago Solana Pay (memo + transferencia con reference) como lo haría una wallet. */
async function pay(payer: KeyPairSigner, recipient: Address, reference: Address, memo: string) {
  const instructions = await createTransfer(rpc, payer, { recipient, amount: Number(AMOUNT), reference, memo });
  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const transaction = await signTransactionMessageWithSigners(message);
  assertIsTransactionWithBlockhashLifetime(transaction);
  await sendAndConfirm(transaction, { commitment: 'confirmed' });
  return getSignatureFromTransaction(transaction);
}

/** El índice de firmas por cuenta puede tardar unos segundos tras la confirmación. */
async function verifyEventually(...args: Parameters<typeof verifySolanaTransaction>) {
  let result = await verifySolanaTransaction(...args);
  for (let i = 0; i < 10 && result.status === 'PENDING'; i++) {
    await new Promise((r) => setTimeout(r, 2000));
    result = await verifySolanaTransaction(...args);
  }
  return result;
}

describe('Solana Pay en Devnet (pagos reales)', () => {
  const merchant = generateReference(); // billetera de la tienda: una cuenta nueva
  const reference = generateReference();
  let orderHash: string;
  let realSignature: string;
  let payerAddress: Address;

  beforeAll(async () => {
    vi.stubEnv('NEXT_PUBLIC_USDC_MINT', ''); // cobro en SOL
    const payer = await loadPayer();
    payerAddress = payer.address;
    await ensureFunded(payer);

    orderHash = await generateOrderHash({
      storeId: 'devnet-test',
      referenceKey: reference,
      recipientAddress: merchant,
      totalUsdc: AMOUNT,
      items: [{ product_id: 'p1', name: 'Producto de prueba', unit_price_usdc: AMOUNT, quantity: 1 }],
    });

    // 1) Una transacción "basura" que menciona la reference pero paga a otro y con otro memo.
    await pay(payer, generateReference(), reference, 'spam');
    // 2) El pago real.
    realSignature = await pay(payer, merchant, reference, orderHash);
  });

  afterAll(() => vi.unstubAllEnvs());

  it('confirma el pago real aunque antes haya una transacción basura con la misma reference', async () => {
    const result = await verifyEventually(rpc, reference, merchant, AMOUNT, orderHash);
    // payer: la wallet que autorizó el pago (para el cliente anónimo del Nivel 2).
    expect(result).toEqual({ status: 'CONFIRMED', signature: realSignature, payer: payerAddress });
  });

  it('rechaza si el memo no coincide con el order_hash', async () => {
    const result = await verifyEventually(rpc, reference, merchant, AMOUNT, 'f'.repeat(64));
    expect(result.status).toBe('INVALID');
  });

  it('rechaza si se pagó menos de lo esperado', async () => {
    const result = await verifyEventually(rpc, reference, merchant, '0.002', orderHash);
    expect(result.status).toBe('INVALID');
  });

  it('rechaza si el destinatario no es la tienda', async () => {
    const result = await verifyEventually(rpc, reference, generateReference(), AMOUNT, orderHash);
    expect(result.status).toBe('INVALID');
  });

  it('confirma un pago armado desde la URL del QR (botón "Pagar con mi wallet")', async () => {
    const payer = await loadPayer();
    const ref = generateReference();
    const hash = await generateOrderHash({
      storeId: 'devnet-test',
      referenceKey: ref,
      recipientAddress: merchant,
      totalUsdc: AMOUNT,
      items: [{ product_id: 'p2', name: 'Otro producto', unit_price_usdc: AMOUNT, quantity: 1 }],
    });
    const url = createSolanaPayUrl({ recipient: merchant, amount: AMOUNT, reference: ref, memo: hash });

    const message = await buildPaymentMessage(rpc, payer, url);
    const transaction = await signTransactionMessageWithSigners(message);
    assertIsTransactionWithBlockhashLifetime(transaction);
    await sendAndConfirm(transaction, { commitment: 'confirmed' });

    const result = await verifyEventually(rpc, ref, merchant, AMOUNT, hash);
    expect(result).toEqual({ status: 'CONFIRMED', signature: getSignatureFromTransaction(transaction), payer: payer.address });
  });

  it('queda PENDING si nadie pagó con esa reference', async () => {
    const result = await verifySolanaTransaction(rpc, generateReference(), merchant, AMOUNT, orderHash);
    expect(result).toEqual({ status: 'PENDING' });
  });
});
