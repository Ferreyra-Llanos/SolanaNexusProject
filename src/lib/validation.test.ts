import { describe, expect, it } from 'vitest';

import { generateReference } from './solana';
import { productSchema, storeSchema, walletSchema } from './validation';

const validProduct = { name: 'Café', description: '', price_usdc: '12.50', stock: '3', image_url: '' };

describe('productSchema', () => {
  it('normaliza un producto válido', () => {
    expect(productSchema.parse(validProduct)).toEqual({
      name: 'Café',
      description: null,
      price_usdc: 12.5,
      stock: 3,
      image_url: null,
    });
  });

  it.each([
    ['precio 0', { price_usdc: '0' }],
    ['precio con coma', { price_usdc: '12,50' }],
    ['precio con 7 decimales', { price_usdc: '1.0000001' }],
    ['stock negativo', { stock: '-1' }],
    ['stock decimal', { stock: '1.5' }],
    ['imagen javascript:', { image_url: 'javascript:alert(1)' }],
    ['nombre vacío', { name: '   ' }],
  ])('rechaza %s', (_case, override) => {
    expect(productSchema.safeParse({ ...validProduct, ...override }).success).toBe(false);
  });
});

describe('storeSchema', () => {
  it('pasa el slug a minúsculas y la billetera vacía a null', () => {
    expect(storeSchema.parse({ name: 'Mi Tienda', slug: 'Mi-Tienda', wallet_address: '' })).toEqual({
      name: 'Mi Tienda',
      slug: 'mi-tienda',
      wallet_address: null,
    });
  });

  it.each(['ab', 'mi tienda', '-mitienda', 'mi--tienda', 'ñandú'])('rechaza el slug "%s"', (slug) => {
    expect(storeSchema.safeParse({ name: 'x', slug, wallet_address: '' }).success).toBe(false);
  });
});

describe('walletSchema', () => {
  it('acepta una dirección Solana', () => {
    const address = generateReference();
    expect(walletSchema.parse(` ${address} `)).toBe(address);
  });

  it('rechaza texto que no es una dirección', () => {
    expect(walletSchema.safeParse('0xabc').success).toBe(false);
  });
});
