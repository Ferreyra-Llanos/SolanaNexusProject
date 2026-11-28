import { parseURL } from '@solana/pay';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createSolanaPayUrl,
  explorerTxUrl,
  formatUsdc,
  fromMicroUnits,
  generateOrderHash,
  generateReference,
  getPaymentCurrency,
  isValidSolanaAddress,
  toMicroUnits,
} from './solana';

const USDC_DEVNET = '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU';

describe('montos en micro-unidades', () => {
  it('convierte decimales sin errores de float', () => {
    expect(toMicroUnits('12.5')).toBe(12_500_000n);
    expect(toMicroUnits(0.1)).toBe(100_000n);
    expect(fromMicroUnits(toMicroUnits('0.1') + toMicroUnits('0.2'))).toBe('0.300000');
  });

  it('rechaza montos inválidos o con más de 6 decimales', () => {
    expect(() => toMicroUnits('1.0000001')).toThrow();
    expect(() => toMicroUnits('-1')).toThrow();
    expect(() => toMicroUnits('abc')).toThrow();
  });

  it('acepta ceros de más al final', () => {
    expect(toMicroUnits('1.50000000')).toBe(1_500_000n);
  });

  it('formatea para mostrar con al menos 2 decimales', () => {
    expect(formatUsdc('12.5')).toBe('12.50');
    expect(formatUsdc('0.000001')).toBe('0.000001');
    expect(formatUsdc(3)).toBe('3.00');
  });
});

describe('reference', () => {
  it('genera direcciones válidas y distintas', () => {
    const a = generateReference();
    expect(isValidSolanaAddress(a)).toBe(true);
    expect(a).not.toBe(generateReference());
  });
});

describe('generateOrderHash', () => {
  const ref = generateReference();
  const base = { storeId: 'store', referenceKey: ref, recipientAddress: ref, totalUsdc: '3.5' };
  const a = { product_id: 'b', name: 'B', unit_price_usdc: '1.5', quantity: 1 };
  const b = { product_id: 'a', name: 'A', unit_price_usdc: '1', quantity: 2 };

  it('es un SHA-256 en hex', async () => {
    expect(await generateOrderHash({ ...base, items: [a, b] })).toMatch(/^[0-9a-f]{64}$/);
  });

  it('no depende del orden de los items ni del formato de los montos', async () => {
    const h1 = await generateOrderHash({ ...base, items: [a, b] });
    const h2 = await generateOrderHash({ ...base, totalUsdc: '3.500000', items: [b, { ...a, unit_price_usdc: '1.50' }] });
    expect(h1).toBe(h2);
  });

  it('cambia si cambia cualquier dato de la orden', async () => {
    const h = await generateOrderHash({ ...base, items: [a, b] });
    expect(await generateOrderHash({ ...base, items: [{ ...a, quantity: 2 }, b] })).not.toBe(h);
    expect(await generateOrderHash({ ...base, recipientAddress: generateReference(), items: [a, b] })).not.toBe(h);
    expect(await generateOrderHash({ ...base, referenceKey: generateReference(), items: [a, b] })).not.toBe(h);
  });
});

describe('createSolanaPayUrl', () => {
  afterEach(() => vi.unstubAllEnvs());

  const recipient = generateReference();
  const reference = generateReference();
  const memo = 'a'.repeat(64);

  it('cobra en USDC cuando hay mint configurado', () => {
    vi.stubEnv('NEXT_PUBLIC_USDC_MINT', USDC_DEVNET);
    const parsed = parseURL(createSolanaPayUrl({ recipient, amount: '3.5', reference, memo, label: 'Tienda' }));
    expect(getPaymentCurrency()).toBe('USDC');
    expect('recipient' in parsed && parsed.recipient).toBe(recipient);
    expect('amount' in parsed && parsed.amount).toBe(3.5);
    expect('splToken' in parsed && parsed.splToken).toBe(USDC_DEVNET);
    expect('memo' in parsed && parsed.memo).toBe(memo);
    expect('reference' in parsed && [parsed.reference].flat()).toEqual([reference]);
  });

  describe('sin mint', () => {
    beforeEach(() => vi.stubEnv('NEXT_PUBLIC_USDC_MINT', ''));

    it('cobra en SOL', () => {
      const parsed = parseURL(createSolanaPayUrl({ recipient, amount: '0.01', reference, memo }));
      expect(getPaymentCurrency()).toBe('SOL');
      expect('splToken' in parsed ? parsed.splToken : undefined).toBeUndefined();
    });
  });

  it('rechaza direcciones inválidas', () => {
    expect(() => createSolanaPayUrl({ recipient: 'nope', amount: '1', reference, memo })).toThrow();
    expect(() => createSolanaPayUrl({ recipient, amount: '1', reference: 'nope', memo })).toThrow();
  });
});

describe('explorerTxUrl', () => {
  it('apunta a Solana Explorer en Devnet', () => {
    expect(explorerTxUrl('SIG')).toBe('https://explorer.solana.com/tx/SIG?cluster=devnet');
  });
});
