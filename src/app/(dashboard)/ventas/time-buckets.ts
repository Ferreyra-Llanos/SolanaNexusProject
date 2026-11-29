'use client';

import { BUSINESS_TIME_ZONE } from '@/lib/business-time';
import { translate, type Locale } from '@/lib/i18n/messages';

/**
 * Agrupación de fechas por día/semana en la zona horaria del negocio,
 * compartida por los gráficos de /ventas.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Zona horaria del negocio: la misma en servidor y navegador, así los gráficos
 * coinciden con el historial, el comprobante y las métricas de Nex.
 */
export function useTimeZone() {
  return BUSINESS_TIME_ZONE;
}

export interface LocalParts {
  dayKey: string; // YYYY-MM-DD en la zona horaria
  weekday: number; // 0 = lunes … 6 = domingo
  hour: number; // 0-23
}

export function makePartsGetter(timeZone: string) {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    hourCycle: 'h23',
  });
  const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return (date: Date): LocalParts => {
    const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
    return {
      dayKey: `${parts.year}-${parts.month}-${parts.day}`,
      weekday: WEEKDAYS.indexOf(parts.weekday),
      hour: Number(parts.hour) % 24,
    };
  };
}

/** Etiquetas de un día YYYY-MM-DD (ya expresado en la zona local). */
export function dayLabels(dayKey: string, locale: Locale = 'es') {
  // Se formatea en UTC al mediodía para que la fecha no se corra al formatear.
  const date = new Date(`${dayKey}T12:00:00Z`);
  const opts = { timeZone: 'UTC' } as const;
  const intl = locale === 'en' ? 'en-US' : 'es';
  return {
    short: date.toLocaleDateString(intl, { ...opts, day: '2-digit', month: '2-digit' }),
    long: date.toLocaleDateString(intl, { ...opts, weekday: 'long', day: 'numeric', month: 'long' }),
  };
}

export interface TimeBucket {
  key: string;
  axisLabel: string;
  label: string;
}

/**
 * Tramos del período: un día cada uno (hasta 31 días) o semanas de 7 días
 * contadas desde hoy hacia atrás (90 días). `bucketOf(dayKey)` devuelve el
 * índice del tramo de un día, o -1 si queda fuera del período.
 */
export function buildTimeBuckets(days: number, until: string, getParts: (d: Date) => LocalParts, locale: Locale = 'es') {
  const untilMs = new Date(until).getTime();
  const dayKeys: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const key = getParts(new Date(untilMs - i * DAY_MS)).dayKey;
    if (dayKeys[dayKeys.length - 1] !== key) dayKeys.push(key);
  }

  const indexByDay = new Map<string, number>();
  let buckets: TimeBucket[];
  let bucketName: string;

  if (days > 31) {
    bucketName = translate(locale, 'chart.week');
    const weeks: string[][] = [];
    [...dayKeys].reverse().forEach((key, idx) => {
      const w = Math.floor(idx / 7);
      (weeks[w] ??= []).unshift(key);
    });
    weeks.reverse();
    buckets = weeks.map((keys, i) => {
      keys.forEach((k) => indexByDay.set(k, i));
      const first = dayLabels(keys[0], locale);
      const last = dayLabels(keys[keys.length - 1], locale);
      return { key: keys[0], axisLabel: first.short, label: translate(locale, 'chart.weekRange', { from: first.long, to: last.long }) };
    });
  } else {
    bucketName = translate(locale, 'chart.day');
    buckets = dayKeys.map((key, i) => {
      indexByDay.set(key, i);
      const l = dayLabels(key, locale);
      return { key, axisLabel: l.short, label: l.long };
    });
  }

  return { bucketName, buckets, bucketOf: (dayKey: string) => indexByDay.get(dayKey) ?? -1 };
}
