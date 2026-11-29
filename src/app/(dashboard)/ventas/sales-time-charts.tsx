'use client';

import { useMemo } from 'react';

import { useLocale, useT } from '@/lib/i18n/client';
import { formatUsdc, fromMicroUnits, toMicroUnits } from '@/lib/solana';

import { ColumnChart, type ColumnDatum } from './column-chart';
import { buildTimeBuckets, makePartsGetter, useTimeZone } from './time-buckets';

const WEEKDAYS = {
  es: { short: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'], long: ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'] },
  en: { short: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'], long: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] },
} as const;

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
  const t = useT();
  const locale = useLocale();

  const { revenueSeries, weekdaySeries, hourSeries, bucketName } = useMemo(() => {
    const getParts = makePartsGetter(timeZone);
    const { bucketName, buckets, bucketOf } = buildTimeBuckets(days, until, getParts, locale);
    const salesLabel = (n: number) => t(n === 1 ? 'chart.sales.one' : 'chart.sales.other', { count: n });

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
      axisLabel: WEEKDAYS[locale].short[i],
      label: WEEKDAYS[locale].long[i],
      value: count,
      valueLabel: salesLabel(count),
    }));

    const hourSeries: ColumnDatum[] = salesByHour.map((count, h) => ({
      key: String(h),
      axisLabel: `${h}`,
      label: t('chart.hourRange', { from: `${String(h).padStart(2, '0')}:00`, to: `${String(h).padStart(2, '0')}:59` }),
      value: count,
      valueLabel: salesLabel(count),
    }));

    return { revenueSeries, weekdaySeries, hourSeries, bucketName };
  }, [sales, days, until, currency, timeZone, t, locale]);

  const countTick = (v: number) => String(v);

  return (
    <div className="space-y-4">
      <ColumnChart
        title={t('chart.revenueBy', { bucket: bucketName, currency })}
        data={revenueSeries}
        formatTick={formatMoneyTick}
        valueHeader={t('chart.revenueHeader', { currency })}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <ColumnChart
          title={t('chart.byWeekday')}
          data={weekdaySeries}
          formatTick={countTick}
          valueHeader={t('chart.salesHeader')}
          integerTicks
        />
        <ColumnChart
          title={t('chart.byHour')}
          data={hourSeries}
          formatTick={countTick}
          valueHeader={t('chart.salesHeader')}
          maxAxisLabels={8}
          integerTicks
        />
      </div>
      <p className="text-xs text-zinc-500">{t('chart.timezone', { zone: timeZone })}</p>
    </div>
  );
}
