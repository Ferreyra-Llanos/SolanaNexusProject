'use client';

import { useId, useState } from 'react';

import { T } from '@/lib/i18n/client';

import { niceScale } from './column-chart';

/**
 * Columnas apiladas de pocas series (2-3), con la misma especificación que
 * ColumnChart: columnas <= 24px, 4px redondeado arriba, 2px de separación entre
 * tramos (el fondo de la tarjeta hace de separador), leyenda siempre visible,
 * tooltip con todas las series y vista de tabla.
 */

export interface StackSeries {
  key: string;
  label: string;
  /** Clases de fondo para claro y oscuro (colores validados con el validador de paleta). */
  colorClass: string;
}

export interface StackDatum {
  key: string;
  axisLabel: string;
  label: string;
  /** Un valor por serie, en el mismo orden que `series` (de abajo hacia arriba). */
  values: number[];
}

interface Props {
  title: string;
  series: StackSeries[];
  data: StackDatum[];
  unit: (n: number) => string;
  maxAxisLabels?: number;
}

export function StackedColumnChart({ title, series, data, unit, maxAxisLabels = 8 }: Props) {
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();

  const totals = data.map((d) => d.values.reduce((a, b) => a + b, 0));
  const max = Math.max(0, ...totals);
  const { top, step } = niceScale(max, true);
  const ticks: number[] = [];
  for (let t = 0; t <= top + step / 2; t += step) ticks.push(t);
  const labelEvery = Math.max(1, Math.ceil(data.length / maxAxisLabels));

  return (
    <figure className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <figcaption className="text-sm font-medium">{title}</figcaption>
        <ul className="flex gap-4 text-xs text-zinc-600 dark:text-zinc-400" aria-label="Leyenda">
          {series.map((s) => (
            <li key={s.key} className="inline-flex items-center gap-1.5">
              <span className={`size-2.5 rounded-sm ${s.colorClass}`} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 flex gap-2">
        <div className="relative h-48 w-12 shrink-0 text-right text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative h-48">
            {ticks.map((t) => (
              <div
                key={t}
                aria-hidden
                className={`absolute inset-x-0 h-px ${t === 0 ? 'bg-[#c2c2c2] dark:bg-[#474747]' : 'bg-[#e7e7e7] dark:bg-[#303030]'}`}
                style={{ bottom: `${(t / top) * 100}%` }}
              />
            ))}

            {max === 0 && (
              <p className="absolute inset-0 flex items-center justify-center text-sm text-zinc-500">
                Sin datos en este período
              </p>
            )}

            <div className="absolute inset-0 flex items-end gap-0.5" role="list" aria-label={title}>
              {data.map((d, i) => {
                const total = totals[i];
                const isActive = active === i;
                const topSeries = d.values.findLastIndex((v) => v > 0);
                const description = series.map((s, si) => `${s.label}: ${unit(d.values[si])}`).join(', ');
                return (
                  <div
                    key={d.key}
                    role="listitem"
                    tabIndex={0}
                    aria-label={`${d.label}. ${description}`}
                    onPointerEnter={() => setActive(i)}
                    onPointerLeave={() => setActive((a) => (a === i ? null : a))}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive((a) => (a === i ? null : a))}
                    className="relative flex h-full min-w-0 flex-1 cursor-default flex-col items-center justify-end outline-none focus-visible:bg-zinc-100 dark:focus-visible:bg-zinc-800"
                  >
                    <div
                      className={`flex w-full max-w-6 flex-col-reverse transition-opacity ${
                        active !== null && !isActive ? 'opacity-60' : ''
                      }`}
                      style={{ height: `${top > 0 ? (total / top) * 100 : 0}%` }}
                    >
                      {series.map((s, si) => {
                        const v = d.values[si];
                        if (v <= 0) return null;
                        return (
                          <div
                            key={s.key}
                            className={`w-full ${s.colorClass} ${si === topSeries ? 'rounded-t-[4px]' : ''} ${
                              si > 0 ? 'mb-0.5' : ''
                            }`}
                            style={{ flexGrow: v, flexBasis: 0 }}
                          />
                        );
                      })}
                    </div>

                    {isActive && (
                      <div
                        role="tooltip"
                        className="pointer-events-none absolute z-10 w-max max-w-56 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-zinc-700 dark:bg-zinc-800"
                        style={{
                          bottom: `calc(${Math.min(top > 0 ? (total / top) * 100 : 0, 80)}% + 8px)`,
                          ...(i < data.length / 3 ? { left: 0 } : i > (data.length * 2) / 3 ? { right: 0 } : {}),
                        }}
                      >
                        <p className="mb-1 text-zinc-500 dark:text-zinc-400">{d.label}</p>
                        {[...series].reverse().map((s) => {
                          const si = series.indexOf(s);
                          return (
                            <p key={s.key} className="flex items-center gap-2">
                              <span className={`h-0.5 w-3 rounded ${s.colorClass}`} aria-hidden />
                              <span className="font-semibold text-zinc-900 dark:text-zinc-100">{unit(d.values[si])}</span>
                              <span className="text-zinc-500 dark:text-zinc-400">{s.label}</span>
                            </p>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-1.5 flex gap-0.5 text-[11px] text-zinc-500 dark:text-zinc-400" aria-hidden>
            {data.map((d, i) => (
              <span key={d.key} className="min-w-0 flex-1 text-center whitespace-nowrap">
                {i % labelEvery === 0 || i === data.length - 1 ? d.axisLabel : ''}
              </span>
            ))}
          </div>
        </div>
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300" aria-controls={tableId}>
          <T k="chart.asTable" />
        </summary>
        <div className="mt-2 max-h-64 overflow-y-auto">
          <table id={tableId} className="w-full text-left">
            <thead className="text-xs text-zinc-500">
              <tr>
                <th className="py-1 font-medium"><T k="chart.period" /></th>
                {series.map((s) => (
                  <th key={s.key} className="py-1 text-right font-medium">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 tabular-nums dark:divide-zinc-800">
              {data.map((d) => (
                <tr key={d.key}>
                  <td className="py-1">{d.label}</td>
                  {d.values.map((v, si) => (
                    <td key={series[si].key} className="py-1 text-right">
                      {unit(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
