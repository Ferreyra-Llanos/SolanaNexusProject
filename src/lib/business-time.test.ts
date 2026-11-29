import { describe, expect, it } from 'vitest';

import { businessDateKey, formatBusinessDateTime, startOfBusinessDay } from './business-time';

const AR = 'America/Argentina/Buenos_Aires';

describe('business-time', () => {
  it('usa el día de Argentina aunque en UTC ya sea el día siguiente', () => {
    // 01:30 UTC del 29/11 = 22:30 del 28/11 en Argentina (UTC-3).
    const now = new Date('2026-11-29T01:30:00Z');
    expect(businessDateKey(now, AR)).toBe('2026-11-28');
    expect(startOfBusinessDay(now, AR).toISOString()).toBe('2026-11-28T03:00:00.000Z');
  });

  it('respeta zonas con horario de verano', () => {
    const now = new Date('2026-07-15T12:00:00Z');
    expect(startOfBusinessDay(now, 'Europe/Madrid').toISOString()).toBe('2026-07-14T22:00:00.000Z');
  });

  it('muestra la hora local del negocio con su desfase', () => {
    const text = formatBusinessDateTime('2026-11-29T01:30:00Z');
    expect(text).toContain('22:30');
    expect(text).toMatch(/ART|GMT-3|UTC-3|-03/);
  });
});
