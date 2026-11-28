'use client';

import { useMemo, useSyncExternalStore } from 'react';

import { formatUsdc, fromMicroUnits, toMicroUnits } from '@/lib/solana';

import { ColumnChart, type ColumnDatum } from './column-chart';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Zona horaria del navegador. En el servidor (y durante la hidratación) se usa
 * UTC; luego React cambia a la del navegador sin error de hidratación.
 */
function useTimeZone() {
  return useSyncExternalStore(
    () => () => {},
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => 'UTC',
  );
}

interface LocalParts {
  dayKey: string; // YYYY-MM-DD en la zona horaria
  weekday: number; // 0 = lunes … 6 = domingo
  hour: number; // 0-23
}

function makePartsGetter(timeZone: string) {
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

const WEEKDAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const WEEKDAY_LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

/** Etiquetas de un día YYYY-MM-DD (ya expresado en la zona local). */
function dayLabels(dayKey: string) {
  // Se formatea en UTC al mediodía para que la fecha no se corra al formatear.
  const date = new Date(`${dayKey}T12:00:00Z`);
  const opts = { timeZone: 'UTC' } as const;
  return {
    short: date.toLocaleDateString('es', { ...opts, day: '2-digit', month: '2-digit' }),
    long: date.toLocaleDateString('es', { ...opts, weekday: 'long', day: 'numeric', month: 'long' }),
  };
}

function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Marca del eje en moneda: hasta 2 decimales, sin ceros sobrantes. */
function formatMoneyTick(value: number) {
  return Number(value.toFixed(2)).toLocaleString('es', { maximumFractionDigits: 2 });
}

export function SalesTimeCharts({
  sales,
  days,
  until,
  currency,
}: {
  sales: { paidAt: string; totalUsdc: string }[];
  days: number;
  until: string;
  currency: string;
}) {
  const timeZone = useTimeZone();

  const { revenueSeries, weekdaySeries, hourSeries, bucketName } = useMemo(() => {
    const getParts = makePartsGetter(timeZone);
    const untilMs = new Date(until).getTime();

    // Días del período en orden (el último es hoy en la zona horaria local).
    const dayKeys: string[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const key = getParts(new Date(untilMs - i * DAY_MS)).dayKey;
      if (dayKeys[dayKeys.length - 1] !== key) dayKeys.push(key);
    }

    const revenueByDay = new Map<string, bigint>(dayKeys.map((k) => [k, 0n]));
    const salesByWeekday = Array<number>(7).fill(0);
    const salesByHour = Array<number>(24).fill(0);

    for (const sale of sales) {
      const p = getParts(new Date(sale.paidAt));
      if (revenueByDay.has(p.dayKey)) {
        revenueByDay.set(p.dayKey, revenueByDay.get(p.dayKey)! + toMicroUnits(sale.totalUsdc));
      }
      if (p.weekday >= 0) salesByWeekday[p.weekday] += 1;
      salesByHour[p.hour] += 1;
    }

    const money = (micro: bigint) => ({
      value: Number(fromMicroUnits(micro)),
      valueLabel: `${formatUsdc(fromMicroUnits(micro))} ${currency}`,
    });

    let revenueSeries: ColumnDatum[];
    let bucketName: string;
    if (days > 31) {
      // 90 días: semanas de 7 días contadas desde hoy hacia atrás.
      bucketName = 'semana';
      const weeks: { keys: string[]; micro: bigint }[] = [];
      [...dayKeys].reverse().forEach((key, idx) => {
        const w = Math.floor(idx / 7);
        weeks[w] ??= { keys: [], micro: 0n };
        weeks[w].keys.unshift(key);
        weeks[w].micro += revenueByDay.get(key) ?? 0n;
      });
      revenueSeries = weeks.reverse().map((w) => {
        const first = dayLabels(w.keys[0]);
        const last = dayLabels(w.keys[w.keys.length - 1]);
        return {
          key: w.keys[0],
          axisLabel: first.short,
          label: `Semana del ${first.long} al ${last.long}`,
          ...money(w.micro),
        };
      });
    } else {
      bucketName = 'día';
      revenueSeries = dayKeys.map((key) => {
        const l = dayLabels(key);
        return { key, axisLabel: l.short, label: l.long, ...money(revenueByDay.get(key) ?? 0n) };
      });
    }

    const weekdaySeries: ColumnDatum[] = salesByWeekday.map((count, i) => ({
      key: String(i),
      axisLabel: WEEKDAY_SHORT[i],
      label: WEEKDAY_LONG[i],
      value: count,
      valueLabel: plural(count, 'venta', 'ventas'),
    }));

    const hourSeries: ColumnDatum[] = salesByHour.map((count, h) => ({
      key: String(h),
      axisLabel: `${h}`,
      label: `${String(h).padStart(2, '0')}:00 a ${String(h).padStart(2, '0')}:59`,
      value: count,
      valueLabel: plural(count, 'venta', 'ventas'),
    }));

    return { revenueSeries, weekdaySeries, hourSeries, bucketName };
  }, [sales, days, until, currency, timeZone]);

  const countTick = (v: number) => String(v);

  return (
    <div className="space-y-4">
      <ColumnChart
        title={`Ingresos por ${bucketName} (${currency})`}
        data={revenueSeries}
        formatTick={formatMoneyTick}
        valueHeader={`Ingresos (${currency})`}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <ColumnChart
          title="Ventas por día de la semana"
          data={weekdaySeries}
          formatTick={countTick}
          valueHeader="Ventas"
          integerTicks
        />
        <ColumnChart
          title="Ventas por hora del día"
          data={hourSeries}
          formatTick={countTick}
          valueHeader="Ventas"
          maxAxisLabels={8}
          integerTicks
        />
      </div>
      <p className="text-xs text-zinc-500">Horarios en tu zona horaria ({timeZone}).</p>
    </div>
  );
}
