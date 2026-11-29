'use client';

import { useMemo } from 'react';

import { useLocale, useT } from '@/lib/i18n/client';

import { StackedColumnChart, type StackSeries } from './stacked-column-chart';
import { buildTimeBuckets, makePartsGetter, useTimeZone } from './time-buckets';

// Paleta categórica validada (slots 1 y 2): azul y naranja.
const SERIES_COLORS = { returning: 'bg-[#257de0] dark:bg-[#338ced]', new: 'bg-[#f47230] dark:bg-[#e76624]' };

/** Ventas de clientes nuevos vs. recurrentes por día (o semana), en la zona horaria del navegador. */
export function CustomerChart({
  orders,
  days,
  until,
}: {
  orders: { paidAt: string; kind: 'new' | 'returning' }[];
  days: number;
  until: string;
}) {
  const timeZone = useTimeZone();
  const t = useT();
  const locale = useLocale();
  const series: StackSeries[] = [
    { key: 'returning', label: t('chart.returning'), colorClass: SERIES_COLORS.returning },
    { key: 'new', label: t('chart.new'), colorClass: SERIES_COLORS.new },
  ];

  const { data, bucketName } = useMemo(() => {
    const getParts = makePartsGetter(timeZone);
    const { bucketName, buckets, bucketOf } = buildTimeBuckets(days, until, getParts, locale);
    const counts = buckets.map(() => ({ returning: 0, new: 0 }));
    for (const o of orders) {
      const b = bucketOf(getParts(new Date(o.paidAt)).dayKey);
      if (b >= 0) counts[b][o.kind] += 1;
    }
    return {
      bucketName,
      data: buckets.map((bucket, i) => ({ ...bucket, values: [counts[i].returning, counts[i].new] })),
    };
  }, [orders, days, until, timeZone, locale]);

  return (
    <StackedColumnChart
      title={t('chart.customersBy', { bucket: bucketName })}
      series={series}
      data={data}
      unit={(n) => t(n === 1 ? 'chart.sales.one' : 'chart.sales.other', { count: n })}
    />
  );
}
