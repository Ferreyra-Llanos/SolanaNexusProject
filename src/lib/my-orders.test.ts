import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readSavedOrders, removeSavedOrder, saveOrder, type SavedOrder } from './my-orders';

/** localStorage en memoria (las pruebas corren en Node, sin navegador). */
function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

const order = (n: number): SavedOrder => ({
  orderId: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  storeName: 'MaskayShop',
  storeSlug: 'maskayshop',
  totalUsdc: '0.100000',
  currency: 'SOL',
  createdAt: new Date(Date.UTC(2026, 10, 28, 12, n)).toISOString(),
});

describe('Mis pedidos (localStorage)', () => {
  beforeEach(() => {
    vi.stubGlobal('window', { localStorage: memoryStorage(), dispatchEvent: () => true });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('guarda pedidos, el más nuevo primero, sin duplicar', () => {
    saveOrder(order(1));
    saveOrder(order(2));
    saveOrder(order(1)); // el mismo pedido vuelve arriba, sin duplicarse
    expect(readSavedOrders().map((o) => o.orderId)).toEqual([order(1).orderId, order(2).orderId]);
  });

  it('conserva como máximo 50 pedidos', () => {
    for (let i = 0; i < 60; i++) saveOrder(order(i));
    const saved = readSavedOrders();
    expect(saved).toHaveLength(50);
    expect(saved[0].orderId).toBe(order(59).orderId);
  });

  it('quita un pedido de la lista', () => {
    saveOrder(order(1));
    saveOrder(order(2));
    removeSavedOrder(order(1).orderId);
    expect(readSavedOrders().map((o) => o.orderId)).toEqual([order(2).orderId]);
  });

  it('ignora datos corruptos o con formato inválido', () => {
    window.localStorage.setItem('emprendechain:mis-pedidos', '{no es json');
    expect(readSavedOrders()).toEqual([]);
    window.localStorage.setItem(
      'emprendechain:mis-pedidos',
      JSON.stringify([order(1), { orderId: 'x' }, { ...order(2), currency: 'BTC' }]),
    );
    expect(readSavedOrders()).toEqual([order(1)]);
  });

  it('no rompe si el navegador bloquea el almacenamiento', () => {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: () => {
          throw new Error('SecurityError');
        },
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
      },
      dispatchEvent: () => true,
    });
    expect(saveOrder(order(1))).toBe(false);
    expect(readSavedOrders()).toEqual([]);
  });
});
