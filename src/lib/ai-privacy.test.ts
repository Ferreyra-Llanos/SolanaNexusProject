import { describe, expect, it } from 'vitest';

import { redactSensitive, sanitizeCatalogText } from './ai-privacy';

const SEED_12 = 'abandon ability able about above absent absorb abstract absurd abuse access accident';
const SEED_24 = `${SEED_12} ${SEED_12}`;

describe('redactSensitive', () => {
  it('oculta frases de recuperación de 12 y 24 palabras', () => {
    expect(redactSensitive(`mi frase es ${SEED_12}`)).toBe('mi frase es [frase de recuperación oculta]');
    expect(redactSensitive(SEED_24)).toBe('[frase de recuperación oculta]');
    expect(redactSensitive(SEED_12.replaceAll(' ', '\n'))).toBe('[frase de recuperación oculta]');
  });

  it('detecta listas numeradas y palabras con mayúscula', () => {
    const numbered = SEED_12.split(' ').map((w, i) => `${i + 1}. ${w}`).join(' ');
    expect(redactSensitive(numbered)).toBe('1. [frase de recuperación oculta]');
    expect(redactSensitive(`Ayuda: ${SEED_12.toUpperCase()} gracias`)).toBe('Ayuda: [frase de recuperación oculta] gracias');
  });

  it('no oculta menos de 12 palabras ni texto que mezcla palabras de la lista', () => {
    const eleven = SEED_12.split(' ').slice(0, 11).join(' ');
    expect(redactSensitive(eleven)).toBe(eleven);
    const mixed = 'busco chocolate animal piano radio video hotel menu final total general normal idea para regalo';
    expect(redactSensitive(mixed)).toBe(mixed);
  });

  it('no confunde frases normales en español con una frase de recuperación', () => {
    const normal = 'hola quiero comprar algo dulce para regalar a mi mama el sabado que viene por favor gracias';
    expect(redactSensitive(normal)).toBe(normal);
    const sinCortas = 'busco remera negra talle grande algodon barata para regalo cumple sobrino quiere jugar futbol';
    expect(redactSensitive(sinCortas)).toBe(sinCortas);
  });

  it('oculta el valor de una contraseña y conserva la etiqueta', () => {
    expect(redactSensitive('mi contraseña es Gato123!')).toBe('mi contraseña es [dato oculto]');
    expect(redactSensitive('password: hunter2')).toBe('password: [dato oculto]');
    expect(redactSensitive('el pin=4321 no anda')).toBe('el pin=[dato oculto] no anda');
  });

  it('no toca usos comunes de "clave"', () => {
    const text = 'la clave del éxito es vender bien';
    expect(redactSensitive(text)).toBe(text);
  });
});

describe('sanitizeCatalogText', () => {
  it('quita enlaces, dominios, emails, teléfonos y usuarios de redes', () => {
    const out = sanitizeCatalogText(
      'Escríbenos al +54 9 11 2345-6789 o a ventas@tienda.com, entra a https://sitio-falso.com/pagar, www.otro.net, pagafacil.shop o @tienda_oficial',
    );
    expect(out).not.toMatch(/2345|ventas@|sitio-falso|otro\.net|pagafacil|@tienda_oficial/);
    expect(out).toContain('[contacto oculto]');
  });

  it('conserva precios, medidas y cantidades', () => {
    const text = 'Torta de 1.5 kg, 20 x 30 cm, pack de 12 unidades por $ 2500. Envío en 48 hs.';
    expect(sanitizeCatalogText(text)).toBe(text);
  });
});
