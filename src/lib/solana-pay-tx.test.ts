import {
  compileTransaction,
  createNoopSigner,
  decompileTransactionMessage,
  getBase64EncodedWireTransaction,
  getCompiledTransactionMessageDecoder,
  getUtf8Decoder,
  lamports,
  type Base64EncodedDataResponse,
  type Blockhash,
} from '@solana/kit';
import { MEMO_PROGRAM_ADDRESS } from '@solana-program/memo';
import { SYSTEM_PROGRAM_ADDRESS } from '@solana-program/system';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createSolanaPayUrl, generateReference } from './solana';
import { buildPaymentMessage, type PaymentRpc } from './solana-pay-tx';
import { getTransferAuthority } from './solana-payer';

/** RPC falso con lo mínimo que consulta un pago en SOL: cuentas y blockhash. */
function fakeRpc(senderLamports: bigint): PaymentRpc {
  return {
    getMultipleAccounts: () => ({
      send: async () => ({
        value: [
          { owner: SYSTEM_PROGRAM_ADDRESS, executable: false, lamports: lamports(senderLamports), data: ['', 'base64'] },
          null, // la billetera de la tienda todavía no existe: es válido en SOL
        ],
      }),
    }),
    getLatestBlockhash: () => ({
      send: async () => ({
        value: { blockhash: '11111111111111111111111111111111' as Blockhash, lastValidBlockHeight: 100n },
      }),
    }),
  } as unknown as PaymentRpc;
}

describe('buildPaymentMessage (botón "Pagar con mi wallet")', () => {
  beforeEach(() => vi.stubEnv('NEXT_PUBLIC_USDC_MINT', '')); // cobro en SOL
  afterEach(() => vi.unstubAllEnvs());

  const buyer = createNoopSigner(generateReference());
  const merchant = generateReference();
  const reference = generateReference();
  const orderHash = 'ab'.repeat(32);
  const url = () => createSolanaPayUrl({ recipient: merchant, amount: '0.01', reference, memo: orderHash });

  it('arma memo con el order_hash y luego la transferencia con la reference', async () => {
    const message = await buildPaymentMessage(fakeRpc(1_000_000_000n), buyer, url());
    const [memo, transfer] = message.instructions;

    expect(message.instructions).toHaveLength(2);
    expect(memo.programAddress).toBe(MEMO_PROGRAM_ADDRESS);
    expect(getUtf8Decoder().decode(memo.data!)).toBe(orderHash);

    expect(transfer.programAddress).toBe(SYSTEM_PROGRAM_ADDRESS);
    expect(transfer.accounts!.map((a) => a.address)).toEqual([buyer.address, merchant, reference]);
  });

  it('el comprador paga la comisión y queda reconocido como pagador (Nivel 2)', async () => {
    const message = await buildPaymentMessage(fakeRpc(1_000_000_000n), buyer, url());
    const compiledTx = compileTransaction(message);
    const compiled = getCompiledTransactionMessageDecoder().decode(compiledTx.messageBytes);
    const wire = getBase64EncodedWireTransaction(compiledTx);

    expect(decompileTransactionMessage(compiled).feePayer.address).toBe(buyer.address);
    expect(getTransferAuthority({ transaction: [wire, 'base64'] as unknown as Base64EncodedDataResponse })).toBe(
      buyer.address,
    );
  });

  it('avisa si el comprador no tiene saldo suficiente', async () => {
    await expect(buildPaymentMessage(fakeRpc(1_000n), buyer, url())).rejects.toThrow('insufficient funds');
  });

  it('rechaza una URL que no es un pago', async () => {
    await expect(buildPaymentMessage(fakeRpc(1_000_000_000n), buyer, 'solana:https://ejemplo.com/api')).rejects.toThrow();
  });
});
