import { describe, expect, it } from 'vitest';

import { localizeApiError, MESSAGE_KEYS, translate } from './messages';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('i18n messages', () => {
  it('cada texto en inglés usa las mismas variables que en español y no está vacío', () => {
    expect(MESSAGE_KEYS.length).toBeGreaterThan(200);
    for (const key of MESSAGE_KEYS) {
      const esText = translate('es', key);
      const enText = translate('en', key);
      expect(enText.trim(), key).not.toBe('');
      expect(placeholders(enText), key).toEqual(placeholders(esText));
    }
  });

  it('reemplaza variables', () => {
    expect(translate('en', 'common.pageOf', { page: 2, pageCount: 5 })).toBe('Page 2 of 5');
    expect(translate('es', 'order.backTo', { name: 'Maskay' })).toBe('Volver a Maskay');
  });

  it('traduce errores de la API por código en inglés y conserva el del servidor en español', () => {
    const error = { code: 'OUT_OF_STOCK', message: 'Stock insuficiente de "Torta"' };
    expect(localizeApiError('es', error)).toBe('Stock insuficiente de "Torta"');
    expect(localizeApiError('en', error)).toMatch(/enough stock/);
    expect(localizeApiError('en', { code: 'DESCONOCIDO', message: 'x' })).toBe('Something went wrong. Please try again.');
  });
});
