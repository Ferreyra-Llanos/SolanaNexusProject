'use client';

import { useId, useState } from 'react';

import { T } from '@/lib/i18n/client';

/**
 * Gráfico de columnas de una sola serie (sin librerías).
 * Especificación: columnas <= 24px con borde superior redondeado de 4px y base
 * cuadrada, separación de 2px, grilla de 1px discreta, tooltip por columna en
 * hover y foco, y una vista de tabla con todos los valores.
 * Un solo color: el título nombra la serie, así que no lleva leyenda.
 */

export interface ColumnDatum {
  key: string;
  /** Etiqueta corta del eje X (p. ej. "12/03", "Lun", "14 h"). */
  axisLabel: string;
  /** Etiqueta larga para tooltip y tabla (p. ej. "miércoles 12 de marzo"). */
  label: string;
  value: number;
  /** Valor formateado para tooltip y tabla. */
  valueLabel: string;
}

interface ColumnChartProps {
  title: string;
  data: ColumnDatum[];
  formatTick: (value: number) => string;
  valueHeader: string;
  /** Máximo de etiquetas visibles en el eje X (se muestran espaciadas). */
  maxAxisLabels?: number;
  /** Conteos: marcas del eje solo en números enteros. */
  integerTicks?: boolean;
}

/** Máximo "redondo" del eje y paso entre marcas (1, 2, 2.5 o 5 × 10^k). */
export function niceScale(max: number, integer: boolean, targetTicks = 4) {
  if (max <= 0) return integer ? { top: 4, step: 1 } : { top: 1, step: 0.25 };
  const rough = max / targetTicks;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? 10 * magnitude;
  if (integer) step = Math.max(1, Math.ceil(step));
  return { top: Math.ceil(max / step) * step, step };
}

export function ColumnChart({
  title,
  data,
  formatTick,
  valueHeader,
  maxAxisLabels = 8,
  integerTicks = false,
}: ColumnChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();

  const max = Math.max(0, ...data.map((d) => d.value));
  const { top, step } = niceScale(max, integerTicks);
  const ticks: number[] = [];
  for (let t = 0; t <= top + step / 2; t += step) ticks.push(Number(t.toFixed(6)));

  const labelEvery = Math.max(1, Math.ceil(data.length / maxAxisLabels));
  const empty = max === 0;

  return (
    <figure className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <figcaption className="text-sm font-medium">{title}</figcaption>

      {/* mt-6: deja aire para la marca superior del eje, que se centra sobre su línea */}
      <div className="mt-6 flex gap-2">
        {/* Eje Y */}
        <div className="relative h-48 w-12 shrink-0 text-right text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400" aria-hidden>
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ bottom: `${(t / top) * 100}%` }}>
              {formatTick(t)}
            </span>
          ))}
        </div>

        <div className="min-w-0 flex-1">
          <div className="relative h-48">
            {/* Grilla (hairline) y línea base */}
            {ticks.map((t) => (
              <div
                key={t}
                aria-hidden
                className={`absolute inset-x-0 h-px ${t === 0 ? 'bg-[#c2c2c2] dark:bg-[#474747]' : 'bg-[#e7e7e7] dark:bg-[#303030]'}`}
                style={{ bottom: `${(t / top) * 100}%` }}
              />
            ))}

            {empty && (
              <p className="absolute inset-0 flex items-center justify-center text-sm text-zinc-500">
                Sin ventas en este período
              </p>
            )}

            <div className="absolute inset-0 flex items-end gap-0.5" role="list" aria-label={title}>
              {data.map((d, i) => {
                const heightPct = top > 0 ? (d.value / top) * 100 : 0;
                const isActive = active === i;
                return (
                  <div
                    key={d.key}
                    role="listitem"
                    tabIndex={0}
                    aria-label={`${d.label}: ${d.valueLabel}`}
                    onPointerEnter={() => setActive(i)}
                    onPointerLeave={() => setActive((a) => (a === i ? null : a))}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive((a) => (a === i ? null : a))}
                    className="relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center outline-none focus-visible:bg-zinc-100 dark:focus-visible:bg-zinc-800"
                  >
                    {d.value > 0 && (
                      <div
                        className={`w-full max-w-6 rounded-t-[4px] transition-opacity ${
                          active !== null && !isActive ? 'opacity-60' : ''
                        } bg-[#257de0] dark:bg-[#338ced]`}
                        style={{ height: `max(${heightPct}%, 2px)` }}
                      />
                    )}
                    {isActive && (
                      <div
                        role="tooltip"
                        className="pointer-events-none absolute z-10 w-max max-w-48 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-zinc-700 dark:bg-zinc-800"
                        style={{
                          bottom: `calc(${Math.min(heightPct, 85)}% + 8px)`,
                          ...(i < data.length / 3 ? { left: 0 } : i > (data.length * 2) / 3 ? { right: 0 } : {}),
                        }}
                      >
                        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{d.valueLabel}</p>
                        <p className="text-zinc-500 dark:text-zinc-400">{d.label}</p>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Eje X */}
          <div className="mt-1.5 flex gap-0.5 text-[11px] text-zinc-500 dark:text-zinc-400" aria-hidden>
            {data.map((d, i) => (
              <span key={d.key} className="min-w-0 flex-1 overflow-visible text-center whitespace-nowrap">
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
                <th className="py-1 text-right font-medium">{valueHeader}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 tabular-nums dark:divide-zinc-800">
              {data.map((d) => (
                <tr key={d.key}>
                  <td className="py-1">{d.label}</td>
                  <td className="py-1 text-right">{d.valueLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
