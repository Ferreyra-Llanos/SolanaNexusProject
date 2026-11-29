import { describe, expect, it } from 'vitest';

import { serializeVerifiableSalesCsv, type VerifiableSale } from './verifiable-sales-csv';

const sale: VerifiableSale = {
  id: 'order-1',
  paid_at: '2026-11-28T15:04:05.000Z',
  total_usdc: 12.5,
  items: [{ product_id: 'product-1', name: 'Mate, "azul"', unit_price_usdc: '12.500000', quantity: 1 }],
  order_hash: 'a'.repeat(64),
  tx_signature: 'signature-1',
  transaction_url: 'https://explorer.solana.com/tx/signature-1?cluster=devnet',
  receipt_address: null,
  receipt_signature: null,
};

describe('serializeVerifiableSalesCsv', () => {
  it('exports transaction proof fields in a UTF-8 CSV', () => {
    const csv = serializeVerifiableSalesCsv([sale], 'USDC');

    expect(csv.startsWith('\uFEFF"order_id","paid_at_utc"')).toBe(true);
    expect(csv).toContain('"2026-11-28T15:04:05.000Z","12.500000","USDC"');
    expect(csv).toContain('"' + 'a'.repeat(64) + '","signature-1"');
    expect(csv).toContain('https://explorer.solana.com/tx/signature-1?cluster=devnet');
    expect(csv).toContain('""product_id""');
  });

  it('returns the header without inventing sales when the period is empty', () => {
    const csv = serializeVerifiableSalesCsv([], 'SOL');

    expect(csv).toContain('"order_hash_sha256","tx_signature"');
    expect(csv.split('\r\n')).toHaveLength(2);
  });
});
