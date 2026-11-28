import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { customerAlias } from './customer-alias';
import { computeCustomerRef, isCustomerRefConfigured } from './customer-ref';

const SECRET = 'a'.repeat(64);
const WALLET = 'Fphi3fmRigW4P4r4LmwxveQriT3yEkNXp32FkcNk8Qj8';

describe('computeCustomerRef', () => {
  beforeEach(() => vi.stubEnv('CUSTOMER_REF_SECRET', SECRET));
  afterEach(() => vi.unstubAllEnvs());

  it('es una huella hex de 64 caracteres que no contiene la wallet', async () => {
    const ref = await computeCustomerRef('store-1', WALLET);
    expect(ref).toMatch(/^[0-9a-f]{64}$/);
    expect(ref).not.toContain(WALLET);
  });

  it('la misma wallet en la misma tienda da siempre la misma huella', async () => {
    expect(await computeCustomerRef('store-1', WALLET)).toBe(await computeCustomerRef('store-1', WALLET));
  });

  it('en otra tienda da una huella distinta (no se puede cruzar entre tiendas)', async () => {
    expect(await computeCustomerRef('store-1', WALLET)).not.toBe(await computeCustomerRef('store-2', WALLET));
  });

  it('cambia si cambia el secreto', async () => {
    const before = await computeCustomerRef('store-1', WALLET);
    vi.stubEnv('CUSTOMER_REF_SECRET', 'b'.repeat(64));
    expect(await computeCustomerRef('store-1', WALLET)).not.toBe(before);
  });

  it('sin secreto (o demasiado corto) devuelve null y no rompe', async () => {
    vi.stubEnv('CUSTOMER_REF_SECRET', '');
    expect(isCustomerRefConfigured()).toBe(false);
    expect(await computeCustomerRef('store-1', WALLET)).toBeNull();
    vi.stubEnv('CUSTOMER_REF_SECRET', 'corto');
    expect(await computeCustomerRef('store-1', WALLET)).toBeNull();
  });
});

describe('customerAlias', () => {
  it('muestra solo los primeros 6 caracteres en mayúsculas', () => {
    expect(customerAlias('a3f9c2' + '0'.repeat(58))).toBe('Cliente #A3F9C2');
  });
});
