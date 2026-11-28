import {
  AccountRole,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  pipe,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Base64EncodedDataResponse,
  type Blockhash,
  type Instruction,
} from '@solana/kit';
import { getAddMemoInstruction } from '@solana-program/memo';
import { getTransferSolInstruction } from '@solana-program/system';
import { getTransferCheckedInstruction, getTransferInstruction } from '@solana-program/token';
import { describe, expect, it } from 'vitest';

import { generateReference } from './solana';
import { getTransferAuthority } from './solana-payer';

/**
 * Arma una transacción como la que arma una wallet de Solana Pay (memo y luego
 * transferencia con reference) y la devuelve con el formato de `getTransaction`.
 */
function asGetTransactionResponse(feePayer: Address, instructions: Instruction[]) {
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayer, m),
    (m) =>
      setTransactionMessageLifetimeUsingBlockhash(
        { blockhash: '11111111111111111111111111111111' as Blockhash, lastValidBlockHeight: 0n },
        m,
      ),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const base64 = getBase64EncodedWireTransaction(compileTransaction(message));
  return { transaction: [base64, 'base64'] as unknown as Base64EncodedDataResponse };
}

function withReference(ix: Instruction, reference: Address): Instruction {
  return { ...ix, accounts: [...(ix.accounts ?? []), { address: reference, role: AccountRole.READONLY }] };
}

describe('getTransferAuthority', () => {
  const buyer = createNoopSigner(generateReference());
  const merchant = generateReference();
  const reference = generateReference();
  const memo = getAddMemoInstruction({ memo: 'hash', signers: [buyer] });

  it('pago en SOL: devuelve el origen de la transferencia', () => {
    const transfer = getTransferSolInstruction({ source: buyer, destination: merchant, amount: 1_000_000n });
    const response = asGetTransactionResponse(buyer.address, [memo, withReference(transfer, reference)]);
    expect(getTransferAuthority(response)).toBe(buyer.address);
  });

  it('pago en USDC con TransferChecked: devuelve el dueño de los fondos', () => {
    const transfer = getTransferCheckedInstruction({
      source: generateReference(), // cuenta de tokens del comprador
      mint: generateReference(),
      destination: generateReference(),
      authority: buyer,
      amount: 1_500_000n,
      decimals: 6,
    });
    const response = asGetTransactionResponse(buyer.address, [memo, withReference(transfer, reference)]);
    expect(getTransferAuthority(response)).toBe(buyer.address);
  });

  it('pago en USDC con Transfer: devuelve el dueño de los fondos', () => {
    const transfer = getTransferInstruction({
      source: generateReference(),
      destination: generateReference(),
      authority: buyer,
      amount: 1_500_000n,
    });
    const response = asGetTransactionResponse(buyer.address, [memo, withReference(transfer, reference)]);
    expect(getTransferAuthority(response)).toBe(buyer.address);
  });

  it('si la comisión la paga otra cuenta, devuelve igual al dueño de los fondos', () => {
    const sponsor = generateReference();
    const transfer = getTransferSolInstruction({ source: buyer, destination: merchant, amount: 1_000_000n });
    const response = asGetTransactionResponse(sponsor, [memo, withReference(transfer, reference)]);
    expect(getTransferAuthority(response)).toBe(buyer.address);
  });

  it('devuelve null si la última instrucción no es una transferencia', () => {
    const response = asGetTransactionResponse(buyer.address, [memo]);
    expect(getTransferAuthority(response)).toBeNull();
  });

  it('devuelve null con datos que no son una transacción', () => {
    expect(getTransferAuthority({ transaction: ['no-es-base64!!', 'base64'] as unknown as Base64EncodedDataResponse })).toBeNull();
  });
});
