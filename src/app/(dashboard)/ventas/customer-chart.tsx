'use client';

import { useMemo } from 'react';

import { StackedColumnChart, type StackSeries } from './stacked-column-chart';
import { buildTimeBuckets, makePartsGetter, useTimeZone } from './time-buckets';

// Paleta categórica validada (slots 1 y 2): azul y naranja, en claro y oscuro.
const SERIES: StackSeries[] = [
  { key: 'returning', label: 'Recurrentes', colorClass: 'bg-[#257de0] dark:bg-[#338ced]' },
  { key: 'new', label: 'Nuevos', colorClass: 'bg-[#f47230] dark:bg-[#e76624]' },
];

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

  const { data, bucketName } = useMemo(() => {
    const getParts = makePartsGetter(timeZone);
    const { bucketName, buckets, bucketOf } = buildTimeBuckets(days, until, getParts);
    const counts = buckets.map(() => ({ returning: 0, new: 0 }));
    for (const o of orders) {
      const b = bucketOf(getParts(new Date(o.paidAt)).dayKey);
      if (b >= 0) counts[b][o.kind] += 1;
    }
    return {
      bucketName,
      data: buckets.map((bucket, i) => ({ ...bucket, values: [counts[i].returning, counts[i].new] })),
    };
  }, [orders, days, until, timeZone]);

  return (
    <StackedColumnChart
      title={`Ventas por ${bucketName}: clientes nuevos y recurrentes`}
      series={SERIES}
      data={data}
      unit={(n) => `${n} ${n === 1 ? 'venta' : 'ventas'}`}
    />
  );
}
