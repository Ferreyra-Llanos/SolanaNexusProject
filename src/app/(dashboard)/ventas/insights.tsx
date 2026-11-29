'use client';

import { ArrowDownRight, ArrowUpRight, CircleExclamationPoint, Minus, PackageX, TriangleExclamationPoint } from 'lucide-react';

import type { SalesDashboard } from '@/lib/analytics';
import { useLocale, useT } from '@/lib/i18n/client';
import { formatUsdc, fromMicroUnits, toMicroUnits } from '@/lib/solana';

/* ---------------------------------------------------------------------------
 * KPIs con comparación contra el período anterior
 * ------------------------------------------------------------------------- */

export type Delta =
  | { kind: 'none' } // sin datos en el período anterior
  | { kind: 'flat' }
  | { kind: 'change'; up: boolean; text: string };

export function percentDelta(current: number, previous: number): Delta {
  if (previous === 0) return current === 0 ? { kind: 'flat' } : { kind: 'none' };
  const pct = ((current - previous) / previous) * 100;
  if (Math.abs(pct) < 0.5) return { kind: 'flat' };
  return { kind: 'change', up: pct > 0, text: `${pct > 0 ? '+' : '−'}${Math.abs(pct).toFixed(0)} %` };
}

function pointsDelta(current: number | null, previous: number | null): Delta {
  if (current === null || previous === null) return { kind: 'none' };
  const pts = (current - previous) * 100;
  if (Math.abs(pts) < 0.5) return { kind: 'flat' };
  return { kind: 'change', up: pts > 0, text: `${pts > 0 ? '+' : '−'}${Math.abs(pts).toFixed(0)} pp` };
}

/** "8.967391" -> "8.970000": redondeo exacto a 2 decimales (centavos) para mostrar. */
export function roundTo2(amount: string) {
  const micro = toMicroUnits(amount);
  const unit = 10_000n; // 0.01 en micro-unidades
  return fromMicroUnits(((micro + unit / 2n) / unit) * unit);
}

function rate(paid: number, created: number) {
  return created > 0 ? paid / created : null;
}

export function DeltaBadge({ delta, days }: { delta: Delta; days: number }) {
  const t = useT();
  if (delta.kind === 'none') {
    return <p className="mt-1 text-xs text-zinc-500">{t('kpi.noPrevious', { days })}</p>;
  }
  if (delta.kind === 'flat') {
    return (
      <p className="mt-1 inline-flex items-center gap-1 text-xs text-zinc-500">
        <Minus className="size-3.5" aria-hidden /> {t('kpi.flat', { days })}
      </p>
    );
  }
  // En todas estas métricas, subir es bueno.
  const Icon = delta.up ? ArrowUpRight : ArrowDownRight;
  return (
    <p
      className={`mt-1 inline-flex items-center gap-1 text-xs font-medium ${
        delta.up ? 'text-[#006c10] dark:text-[#53c556]' : 'text-[#c42f30] dark:text-[#eb6263]'
      }`}
    >
      <Icon className="size-3.5" aria-hidden />
      {delta.text}
      <span className="font-normal text-zinc-500">{t('kpi.vs', { days })}</span>
    </p>
  );
}

export function KpiRow({ dashboard, currency }: { dashboard: SalesDashboard; currency: string }) {
  const { current: c, previous: p, days } = dashboard;
  const t = useT();
  const locale = useLocale();
  const num = (n: number) => n.toLocaleString(locale === 'en' ? 'en-US' : 'es');
  const conv = rate(c.checkoutsPaid, c.checkoutsCreated);
  const prevConv = rate(p.checkoutsPaid, p.checkoutsCreated);

  const tiles = [
    {
      label: t('kpi.revenue'),
      value: `${formatUsdc(c.revenueUsdc)} ${currency}`,
      delta: percentDelta(Number(c.revenueUsdc), Number(p.revenueUsdc)),
    },
    {
      label: t('kpi.paidSales'),
      value: num(c.salesCount),
      delta: percentDelta(c.salesCount, p.salesCount),
      hint: t('kpi.units', { count: num(c.unitsSold) }),
    },
    {
      label: t('kpi.avgTicket'),
      value: `${formatUsdc(roundTo2(c.averageTicketUsdc))} ${currency}`,
      delta: p.salesCount ? percentDelta(Number(c.averageTicketUsdc), Number(p.averageTicketUsdc)) : ({ kind: 'none' } as Delta),
    },
    {
      label: t('kpi.conversion'),
      value: conv === null ? '—' : `${(conv * 100).toFixed(0)} %`,
      delta: pointsDelta(conv, prevConv),
      hint:
        c.checkoutsCreated > 0
          ? t('kpi.conversionHint', { paid: c.checkoutsPaid, created: c.checkoutsCreated })
          : t('kpi.noCheckouts'),
    },
  ];

  return (
    <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.label} className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <dt className="text-sm text-zinc-500">{tile.label}</dt>
          <dd className="mt-1 text-2xl font-semibold">{tile.value}</dd>
          <dd>
            <DeltaBadge delta={tile.delta} days={days} />
          </dd>
          {tile.hint && <dd className="mt-1 text-xs text-zinc-500">{tile.hint}</dd>}
        </div>
      ))}
    </dl>
  );
}

/* ---------------------------------------------------------------------------
 * Ranking de productos por ingresos (barras horizontales, un solo tono)
 * ------------------------------------------------------------------------- */

const MAX_RANKED = 8;

export function ProductRanking({ dashboard, currency }: { dashboard: SalesDashboard; currency: string }) {
  const t = useT();
  const all = dashboard.productRevenue;
  let rows = all.slice(0, MAX_RANKED).map((p) => ({ ...p, key: p.productId }));
  if (all.length > MAX_RANKED) {
    // El resto se agrupa en "Otros" en lugar de alargar la lista.
    const rest = all.slice(MAX_RANKED);
    const restMicro = rest.reduce((sum, p) => sum + toMicroUnits(p.revenueUsdc), 0n);
    rows = [
      ...rows,
      {
        key: 'otros',
        productId: 'otros',
        name: t('rank.others', { count: rest.length }),
        unitsSold: rest.reduce((n, p) => n + p.unitsSold, 0),
        revenueUsdc: fromMicroUnits(restMicro),
        share: rest.reduce((s, p) => s + p.share, 0),
      },
    ];
  }
  const max = Math.max(0, ...rows.map((r) => Number(r.revenueUsdc)));

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="text-sm font-medium">{t('rank.title', { currency })}</h2>
      {rows.length === 0 ? (
        <p className="py-8 text-center text-sm text-zinc-500">{t('rank.empty')}</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {rows.map((r, i) => {
            const pct = max > 0 ? (Number(r.revenueUsdc) / max) * 100 : 0;
            return (
              <li key={r.key} className="grid grid-cols-[minmax(0,10rem)_1fr] items-center gap-3 text-sm sm:grid-cols-[minmax(0,14rem)_1fr]">
                <span className="truncate" title={r.name}>
                  <span className="mr-1 tabular-nums text-zinc-400">{r.key === 'otros' ? '' : `${i + 1}.`}</span>
                  {r.name}
                </span>
                <div className="flex min-w-0 items-center gap-2">
                  <div className="h-3 min-w-0 flex-1">
                    <div
                      className="h-full rounded-r-[4px] bg-[#257de0] dark:bg-[#338ced]"
                      style={{ width: `max(${pct}%, 2px)` }}
                      aria-hidden
                    />
                  </div>
                  <span className="w-36 shrink-0 text-right text-xs tabular-nums">
                    <span className="font-medium">{formatUsdc(r.revenueUsdc)}</span>
                    <span className="text-zinc-500">
                      {' '}
                      · {(r.share * 100).toFixed(0)} % · {t('rank.units', { count: r.unitsSold })}
                    </span>
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------------------
 * Inventario: días de stock restantes y productos sin ventas
 * ------------------------------------------------------------------------- */

const CRITICAL_DAYS = 7;
const WARNING_DAYS = 14;

function StockStatus({ stock, daysLeft }: { stock: number; daysLeft: number | null }) {
  const t = useT();
  if (stock === 0) {
    return (
      <span className="inline-flex items-center gap-1">
        <CircleExclamationPoint className="size-4 text-[#dc3c3d]" aria-hidden /> {t('store.soldOut')}
      </span>
    );
  }
  if (daysLeft === null) return <span className="text-zinc-500">{t('stock.noSales')}</span>;
  const label = daysLeft < 1 ? t('stock.lessThanDay') : t('stock.days', { days: Math.round(daysLeft) });
  if (daysLeft < CRITICAL_DAYS) {
    return (
      <span className="inline-flex items-center gap-1">
        <CircleExclamationPoint className="size-4 text-[#dc3c3d]" aria-hidden /> {label} · {t('stock.critical')}
      </span>
    );
  }
  if (daysLeft < WARNING_DAYS) {
    return (
      <span className="inline-flex items-center gap-1">
        <TriangleExclamationPoint className="size-4 text-[#d28e05] dark:text-[#fbb315]" aria-hidden /> {label} · {t('stock.restock')}
      </span>
    );
  }
  return <span>{label}</span>;
}

/** Menor = más urgente: agotados primero, luego por días restantes. */
function urgency(p: { stock: number; daysLeft: number | null }) {
  if (p.stock === 0) return -1;
  return p.daysLeft ?? Number.POSITIVE_INFINITY;
}

export function InventoryHealth({ dashboard }: { dashboard: SalesDashboard }) {
  const { inventory, days } = dashboard;
  const t = useT();

  // Primero lo urgente: agotados y luego los que se agotan antes.
  const selling = inventory
    .filter((p) => p.stock === 0 || p.daysLeft !== null)
    .sort((a, b) => urgency(a) - urgency(b));
  const idle = inventory.filter((p) => p.stock > 0 && p.unitsSold === 0).sort((a, b) => b.stock - a.stock);

  return (
    <section className="grid gap-4 lg:grid-cols-[3fr_2fr]">
      <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-medium">{t('stock.title')}</h2>
        <p className="mt-0.5 text-xs text-zinc-500">{t('stock.pace', { days })}</p>
        {selling.length === 0 ? (
          <p className="py-8 text-center text-sm text-zinc-500">{t('stock.noneSold')}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="py-1.5 font-medium">{t('order.col.product')}</th>
                  <th className="py-1.5 text-right font-medium">{t('stock.colStock')}</th>
                  <th className="py-1.5 text-right font-medium">{t('stock.colSold')}</th>
                  <th className="py-1.5 pl-4 font-medium">{t('stock.colRunsOut')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {selling.slice(0, 10).map((p) => (
                  <tr key={p.productId}>
                    <td className="max-w-48 truncate py-2" title={p.name}>
                      {p.name}
                    </td>
                    <td className="py-2 text-right tabular-nums">{p.stock}</td>
                    <td className="py-2 text-right tabular-nums">{p.unitsSold}</td>
                    <td className="py-2 pl-4 whitespace-nowrap">
                      <StockStatus stock={p.stock} daysLeft={p.daysLeft} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <PackageX className="size-4 text-zinc-500" aria-hidden /> {t('stock.idleTitle', { days })}
        </h2>
        <p className="mt-0.5 text-xs text-zinc-500">{t('stock.idleHint')}</p>
        {idle.length === 0 ? (
          <p className="py-8 text-center text-sm text-zinc-500">{t('stock.allSold')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-zinc-100 text-sm dark:divide-zinc-800">
            {idle.slice(0, 8).map((p) => (
              <li key={p.productId} className="flex justify-between gap-3 py-2">
                <span className="truncate" title={p.name}>
                  {p.name}
                </span>
                <span className="shrink-0 tabular-nums text-zinc-500">{t('stock.inStock', { count: p.stock })}</span>
              </li>
            ))}
            {idle.length > 8 && <li className="py-2 text-xs text-zinc-500">{t('stock.more', { count: idle.length - 8 })}</li>}
          </ul>
        )}
      </div>
    </section>
  );
}
