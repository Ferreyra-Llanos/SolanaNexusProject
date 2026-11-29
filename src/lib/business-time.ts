/**
 * Zona horaria única del negocio. Todas las fechas visibles y los cortes de
 * métricas ("hoy", días, horas) usan esta zona, para que el panel, los gráficos,
 * el comprobante y Nex muestren las mismas cifras sin importar dónde corra el
 * servidor o qué zona tenga el navegador.
 */
export const BUSINESS_TIME_ZONE =
  process.env.NEXT_PUBLIC_BUSINESS_TIME_ZONE?.trim() || 'America/Argentina/Buenos_Aires';

export type DateLocale = 'es' | 'en';
const INTL_LOCALE: Record<DateLocale, string> = { es: 'es-AR', en: 'en-US' };

/** Fecha y hora en la zona del negocio, con el desfase visible (p. ej. "GMT-3"). */
export function formatBusinessDateTime(
  value: string | Date,
  dateStyle: 'medium' | 'long' = 'medium',
  locale: DateLocale = 'es',
): string {
  const date = new Date(value);
  const LOCALE = INTL_LOCALE[locale];
  const base = date.toLocaleString(LOCALE, {
    dateStyle,
    timeStyle: 'short',
    hourCycle: 'h23',
    timeZone: BUSINESS_TIME_ZONE,
  });
  const zone = new Intl.DateTimeFormat(LOCALE, { timeZone: BUSINESS_TIME_ZONE, timeZoneName: 'short' })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName')?.value;
  return zone ? `${base} (${zone})` : base;
}

export function formatBusinessDate(value: string | Date, locale: DateLocale = 'es'): string {
  return new Date(value).toLocaleDateString(INTL_LOCALE[locale], { dateStyle: 'medium', timeZone: BUSINESS_TIME_ZONE });
}

/** YYYY-MM-DD de `date` en la zona del negocio. */
export function businessDateKey(date = new Date(), timeZone = BUSINESS_TIME_ZONE): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

/** Desfase de la zona respecto de UTC en ms (positivo al este) en el instante `date`. */
function zoneOffsetMs(date: Date, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour) % 24,
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/** Instante (UTC) en que empieza el día de `now` en la zona del negocio. */
export function startOfBusinessDay(now = new Date(), timeZone = BUSINESS_TIME_ZONE): Date {
  const [y, m, d] = businessDateKey(now, timeZone).split('-').map(Number);
  const midnightAsUtc = Date.UTC(y, m - 1, d);
  // Se corrige dos veces por si la medianoche cae cerca de un cambio de horario.
  let guess = midnightAsUtc - zoneOffsetMs(new Date(midnightAsUtc), timeZone);
  guess = midnightAsUtc - zoneOffsetMs(new Date(guess), timeZone);
  return new Date(guess);
}
