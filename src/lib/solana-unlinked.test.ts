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
  type Blockhash,
  type Instruction,
  type Signature,
} from '@solana/kit';
import { getTransferSolInstruction } from '@solana-program/system';
import { findAssociatedTokenPda, getTransferCheckedInstruction, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token';
import { describe, expect, it } from 'vitest';

import { generateReference } from './solana';
import { findUnlinkedTransfer } from './solana-unlinked';

const buyer = createNoopSigner(generateReference());
const merchant = generateReference();
const reference = generateReference();
const ORDER_CREATED = new Date('2026-11-28T20:00:00Z');
const at = (iso: string) => BigInt(Math.floor(new Date(iso).getTime() / 1000));

function wire(instructions: Instruction[]) {
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(buyer.address, m),
    (m) =>
      setTransactionMessageLifetimeUsingBlockhash(
        { blockhash: '11111111111111111111111111111111' as Blockhash, lastValidBlockHeight: 0n },
        m,
      ),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  return getBase64EncodedWireTransaction(compileTransaction(message));
}

const solTransfer = (lamports: bigint, withReference = false): Instruction => {
  const ix = getTransferSolInstruction({ source: buyer, destination: merchant, amount: lamports });
  return withReference
    ? { ...ix, accounts: [...ix.accounts, { address: reference, role: AccountRole.READONLY }] }
    : ix;
};

interface FakeTx {
  signature: string;
  blockTime: bigint | null;
  err?: unknown;
  instructions: Instruction[];
}

/** RPC falso: devuelve las firmas de la dirección consultada y cada transacción en base64. */
function fakeRpc(byAddress: Record<string, FakeTx[]>) {
  const all = Object.values(byAddress).flat();
  return {
    getSignaturesForAddress: (address: Address) => ({
      send: async () =>
        (byAddress[address] ?? []).map((t) => ({ signature: t.signature, blockTime: t.blockTime, err: t.err ?? null })),
    }),
    getTransaction: (signature: Signature) => ({
      send: async () => {
        const t = all.find((x) => x.signature === signature);
        return t ? { transaction: [wire(t.instructions), 'base64'], meta: { err: t.err ?? null } } : null;
      },
    }),
  } as unknown as Parameters<typeof findUnlinkedTransfer>[0];
}

const query = { recipient: merchant, amount: '0.1', reference, since: ORDER_CREATED };

describe('findUnlinkedTransfer (pagos sin datos del pedido)', () => {
  it('detecta un envío de SOL del monto exacto, sin reference, posterior a la orden', async () => {
    const rpc = fakeRpc({
      [merchant]: [{ signature: 'suelta', blockTime: at('2026-11-28T20:00:51Z'), instructions: [solTransfer(100_000_000n)] }],
    });
    expect(await findUnlinkedTransfer(rpc, query)).toBe('suelta');
  });

  it('ignora montos distintos, transferencias anteriores a la orden y las que fallaron', async () => {
    const rpc = fakeRpc({
      [merchant]: [
        { signature: 'otro-monto', blockTime: at('2026-11-28T20:01:00Z'), instructions: [solTransfer(200_000_000n)] },
        { signature: 'anterior', blockTime: at('2026-11-28T19:00:00Z'), instructions: [solTransfer(100_000_000n)] },
        { signature: 'fallida', blockTime: at('2026-11-28T20:02:00Z'), err: { InstructionError: [0, 'x'] }, instructions: [solTransfer(100_000_000n)] },
      ],
    });
    expect(await findUnlinkedTransfer(rpc, query)).toBeNull();
  });

  it('no cuenta como suelta una transferencia que sí trae la reference de la orden', async () => {
    const rpc = fakeRpc({
      [merchant]: [{ signature: 'con-ref', blockTime: at('2026-11-28T20:01:00Z'), instructions: [solTransfer(100_000_000n, true)] }],
    });
    expect(await findUnlinkedTransfer(rpc, query)).toBeNull();
  });

  it('en USDC busca en la cuenta de tokens de la tienda', async () => {
    const mint = generateReference();
    const [merchantAta] = await findAssociatedTokenPda({ owner: merchant, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS });
    const usdc = getTransferCheckedInstruction({
      source: generateReference(),
      mint,
      destination: merchantAta,
      authority: buyer,
      amount: 100_000n, // 0.1 USDC
      decimals: 6,
    });
    const rpc = fakeRpc({ [merchantAta]: [{ signature: 'usdc-suelta', blockTime: at('2026-11-28T20:05:00Z'), instructions: [usdc] }] });
    expect(await findUnlinkedTransfer(rpc, { ...query, mint })).toBe('usdc-suelta');
  });
});
