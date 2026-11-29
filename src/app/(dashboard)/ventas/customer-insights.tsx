'use client';

import { Info, UserCheck } from 'lucide-react';

import type { CustomerMetrics } from '@/lib/analytics';
import { formatBusinessDate } from '@/lib/business-time';
import { useLocale, useT } from '@/lib/i18n/client';
import { formatUsdc } from '@/lib/solana';

import { CustomerChart } from './customer-chart';
import { DeltaBadge, percentDelta, roundTo2, type Delta } from './insights';

/**
 * Nivel 2: clientes anónimos. Solo muestra totales y seudónimos ("Cliente #A3F9C2"):
 * ni wallets ni la huella completa llegan a la página.
 */
export function CustomerInsights({ metrics, currency }: { metrics: CustomerMetrics; currency: string }) {
  const { current: c, previous: p, lifetime, days } = metrics;
  const t = useT();
  const locale = useLocale();
  const num = (n: number, digits = 0) => n.toLocaleString(locale === 'en' ? 'en-US' : 'es', { maximumFractionDigits: digits });
  const missing = c.totalSales - c.identifiedSales;

  if (lifetime.customers === 0 && c.totalSales === 0) {
    return (
      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <UserCheck className="size-4 text-zinc-500" aria-hidden /> {t('cust.title')}
        </h2>
        <p className="py-6 text-center text-sm text-zinc-500">
          {t('cust.empty')}
        </p>
      </section>
    );
  }

  const tiles: { label: string; value: string; delta?: Delta; hint?: string }[] = [
    {
      label: t('cust.unique'),
      value: num(c.uniqueCustomers),
      delta: percentDelta(c.uniqueCustomers, p.uniqueCustomers),
      hint: `${t(c.newCustomers === 1 ? 'cust.new.one' : 'cust.new.other', { count: c.newCustomers })} · ${t(
        c.returningCustomers === 1 ? 'cust.returning.one' : 'cust.returning.other',
        { count: c.returningCustomers },
      )}`,
    },
    {
      label: t('cust.cameBack'),
      value: num(c.returningCustomers),
      delta: percentDelta(c.returningCustomers, p.returningCustomers),
      hint: t('cust.cameBackHint'),
    },
    {
      label: t('cust.repeatRate'),
      value: lifetime.repeatRate === null ? '—' : `${Math.round(lifetime.repeatRate * 100)} %`,
      hint: t('cust.repeatHint', { repeat: lifetime.repeatCustomers, total: lifetime.customers }),
    },
    {
      label: t('cust.ltv'),
      value: `${formatUsdc(roundTo2(lifetime.averageLifetimeValueUsdc))} ${currency}`,
      hint:
        lifetime.averageOrdersPerCustomer === null
          ? undefined
          : t('cust.ltvHint', { count: num(lifetime.averageOrdersPerCustomer, 1) }),
    },
  ];

  return (
    <section className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <UserCheck className="size-5 text-violet-600" aria-hidden /> {t('cust.title')}
        </h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          {t('cust.explain')}
        </p>
      </div>

      {missing > 0 && (
        <p className="flex items-start gap-2 rounded-lg bg-zinc-100 p-3 text-sm text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {t('cust.partial', { identified: c.identifiedSales, total: c.totalSales })}{' '}
            <code className="font-mono text-xs">npm run db:backfill-customers</code>.
          </span>
        </p>
      )}

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.label} className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <dt className="text-sm text-zinc-500">{tile.label}</dt>
            <dd className="mt-1 text-2xl font-semibold">{tile.value}</dd>
            {tile.delta && (
              <dd>
                <DeltaBadge delta={tile.delta} days={days} />
              </dd>
            )}
            {tile.hint && <dd className="mt-1 text-xs text-zinc-500">{tile.hint}</dd>}
          </div>
        ))}
      </dl>

      <CustomerChart orders={metrics.orders} days={days} until={metrics.until} />

      <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h3 className="text-sm font-medium">{t('cust.top')}</h3>
        {metrics.topCustomers.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-500">{t('cust.topEmpty')}</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="py-1.5 font-medium">{t('cust.col.customer')}</th>
                  <th className="py-1.5 text-right font-medium">{t('cust.col.purchases')}</th>
                  <th className="py-1.5 text-right font-medium">{t('cust.col.spent', { currency })}</th>
                  <th className="py-1.5 text-right font-medium">{t('cust.col.total')}</th>
                  <th className="py-1.5 pl-4 font-medium">{t('cust.col.since')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 tabular-nums dark:divide-zinc-800">
                {metrics.topCustomers.map((cust) => (
                  <tr key={cust.alias}>
                    <td className="py-2 font-mono text-xs">
                      {cust.alias}
                      {cust.isNew && (
                        <span className="ml-2 rounded-full bg-violet-100 px-1.5 py-0.5 font-sans text-[10px] font-medium text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                          {t('cust.newBadge')}
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right">{cust.orders}</td>
                    <td className="py-2 text-right">{formatUsdc(cust.spentUsdc)}</td>
                    <td className="py-2 text-right">{cust.lifetimeOrders}</td>
                    <td className="py-2 pl-4 whitespace-nowrap text-zinc-500">
                      {formatBusinessDate(cust.firstPurchaseAt, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
