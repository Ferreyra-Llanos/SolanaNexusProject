'use client';

import { useMemo } from 'react';

import { formatUsdc, fromMicroUnits, toMicroUnits } from '@/lib/solana';

import { ColumnChart, type ColumnDatum } from './column-chart';
import { buildTimeBuckets, makePartsGetter, useTimeZone } from './time-buckets';

const WEEKDAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const WEEKDAY_LONG = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];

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
    const { bucketName, buckets, bucketOf } = buildTimeBuckets(days, until, getParts);

    const revenueByBucket = buckets.map(() => 0n);
    const salesByWeekday = Array<number>(7).fill(0);
    const salesByHour = Array<number>(24).fill(0);

    for (const sale of sales) {
      const p = getParts(new Date(sale.paidAt));
      const b = bucketOf(p.dayKey);
      if (b >= 0) revenueByBucket[b] += toMicroUnits(sale.totalUsdc);
      if (p.weekday >= 0) salesByWeekday[p.weekday] += 1;
      salesByHour[p.hour] += 1;
    }

    const revenueSeries: ColumnDatum[] = buckets.map((bucket, i) => ({
      ...bucket,
      value: Number(fromMicroUnits(revenueByBucket[i])),
      valueLabel: `${formatUsdc(fromMicroUnits(revenueByBucket[i]))} ${currency}`,
    }));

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
