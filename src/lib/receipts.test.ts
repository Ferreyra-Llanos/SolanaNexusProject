import { createHash } from 'node:crypto';

import { AccountRole, getAddressEncoder, getBase58Decoder, type Address } from '@solana/kit';
import { describe, expect, it } from 'vitest';

import {
  anchorDiscriminator,
  buildRegisterReceiptInstruction,
  getConfigAddress,
  getReceiptAddress,
  SYSTEM_PROGRAM_ADDRESS,
} from './receipts';

const PROGRAM_ID = 'Ejwsm3qVXqzrTAKuZcFgJfYhEao776ezQvqMwXWzdyhm' as Address;
const AUTHORITY = 'DUQGtTg3X9idjXpkpBFG5xuLdQieEpjxjqQquWTMFa3W' as Address;
const STORE = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU' as Address;
const ORDER_HASH = 'a7ce9e0798ae60920c5b0b69e9bc743fbb3cd3cf65e20f7b3376a2cdfe02d5d7';
const SIGNATURE = getBase58Decoder().decode(new Uint8Array(64).fill(7));

describe('anchorDiscriminator', () => {
  it('son los primeros 8 bytes de sha256("global:<instrucción>")', () => {
    const expected = createHash('sha256').update('global:register_receipt').digest().subarray(0, 8);
    expect([...anchorDiscriminator('register_receipt')]).toEqual([...expected]);
  });
});

describe('PDAs', () => {
  it('el recibo depende del order_hash y es determinista', async () => {
    const a = await getReceiptAddress(PROGRAM_ID, ORDER_HASH);
    const b = await getReceiptAddress(PROGRAM_ID, ORDER_HASH);
    const c = await getReceiptAddress(PROGRAM_ID, 'f'.repeat(64));
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('rechaza un order_hash mal formado', async () => {
    await expect(getReceiptAddress(PROGRAM_ID, 'xyz')).rejects.toThrow();
  });
});

describe('buildRegisterReceiptInstruction', () => {
  it('codifica los argumentos en el orden de Anchor (Borsh)', async () => {
    const { instruction, receiptAddress } = await buildRegisterReceiptInstruction(PROGRAM_ID, AUTHORITY, {
      orderHash: ORDER_HASH,
      storeWallet: STORE,
      mint: undefined,
      amount: 1_000_000n,
      paymentSignature: SIGNATURE,
    });
    const data = instruction.data!;
    expect(data.length).toBe(8 + 32 + 32 + 32 + 8 + 64);
    expect([...data.subarray(0, 8)]).toEqual([...anchorDiscriminator('register_receipt')]);
    expect(Buffer.from(data.subarray(8, 40)).toString('hex')).toBe(ORDER_HASH);
    expect([...data.subarray(40, 72)]).toEqual([...getAddressEncoder().encode(STORE)]);
    expect([...data.subarray(72, 104)]).toEqual(new Array(32).fill(0)); // SOL = Pubkey::default()
    expect(Buffer.from(data.subarray(104, 112)).readBigUInt64LE()).toBe(1_000_000n);
    expect([...data.subarray(112, 176)]).toEqual(new Array(64).fill(7));

    expect(instruction.programAddress).toBe(PROGRAM_ID);
    expect(instruction.accounts).toEqual([
      { address: await getConfigAddress(PROGRAM_ID), role: AccountRole.WRITABLE },
      { address: receiptAddress, role: AccountRole.WRITABLE },
      { address: AUTHORITY, role: AccountRole.WRITABLE_SIGNER },
      { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY },
    ]);
  });

  it('rechaza montos no positivos', async () => {
    await expect(
      buildRegisterReceiptInstruction(PROGRAM_ID, AUTHORITY, {
        orderHash: ORDER_HASH,
        storeWallet: STORE,
        amount: 0n,
        paymentSignature: SIGNATURE,
      }),
    ).rejects.toThrow();
  });
});
