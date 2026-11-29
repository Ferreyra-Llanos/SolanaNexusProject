import { Info, UserCheck } from 'lucide-react';

import type { CustomerMetrics } from '@/lib/analytics';
import { formatBusinessDate } from '@/lib/business-time';
import { formatUsdc } from '@/lib/solana';

import { CustomerChart } from './customer-chart';
import { DeltaBadge, percentDelta, roundTo2, type Delta } from './insights';

/**
 * Nivel 2: clientes anónimos. Solo muestra totales y seudónimos ("Cliente #A3F9C2"):
 * ni wallets ni la huella completa llegan a la página.
 */
export function CustomerInsights({ metrics, currency }: { metrics: CustomerMetrics; currency: string }) {
  const { current: c, previous: p, lifetime, days } = metrics;
  const periodText = `${days} días`;
  const missing = c.totalSales - c.identifiedSales;

  if (lifetime.customers === 0 && c.totalSales === 0) {
    return (
      <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="flex items-center gap-2 text-sm font-medium">
          <UserCheck className="size-4 text-zinc-500" aria-hidden /> Clientes
        </h2>
        <p className="py-6 text-center text-sm text-zinc-500">
          Todavía no hay ventas con cliente identificado. Aparecerán aquí con las próximas compras.
        </p>
      </section>
    );
  }

  const tiles: { label: string; value: string; delta?: Delta; hint?: string }[] = [
    {
      label: 'Clientes únicos',
      value: c.uniqueCustomers.toLocaleString('es'),
      delta: percentDelta(c.uniqueCustomers, p.uniqueCustomers),
      hint: `${c.newCustomers} ${c.newCustomers === 1 ? 'nuevo' : 'nuevos'} · ${c.returningCustomers} ${
        c.returningCustomers === 1 ? 'recurrente' : 'recurrentes'
      }`,
    },
    {
      label: 'Clientes que volvieron',
      value: c.returningCustomers.toLocaleString('es'),
      delta: percentDelta(c.returningCustomers, p.returningCustomers),
      hint: 'Ya habían comprado antes de este período',
    },
    {
      label: 'Tasa de recompra',
      value: lifetime.repeatRate === null ? '—' : `${Math.round(lifetime.repeatRate * 100)} %`,
      hint: `${lifetime.repeatCustomers} de ${lifetime.customers} clientes compraron 2 o más veces (histórico)`,
    },
    {
      label: 'Valor de vida promedio',
      value: `${formatUsdc(roundTo2(lifetime.averageLifetimeValueUsdc))} ${currency}`,
      hint:
        lifetime.averageOrdersPerCustomer === null
          ? undefined
          : `≈ ${lifetime.averageOrdersPerCustomer.toLocaleString('es', { maximumFractionDigits: 1 })} compras por cliente (histórico)`,
    },
  ];

  return (
    <section className="space-y-4">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-semibold">
          <UserCheck className="size-5 text-violet-600" aria-hidden /> Clientes
        </h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Cada cliente es una billetera, identificada con un código anónimo: no se guarda su dirección.
        </p>
      </div>

      {missing > 0 && (
        <p className="flex items-start gap-2 rounded-lg bg-zinc-100 p-3 text-sm text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {c.identifiedSales} de {c.totalSales} ventas de este período tienen cliente identificado: las cifras de
            clientes cuentan solo esas. Las ventas anteriores a esta función se completan con{' '}
            <code className="font-mono text-xs">npm run db:backfill-customers</code>.
          </span>
        </p>
      )}

      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <dt className="text-sm text-zinc-500">{t.label}</dt>
            <dd className="mt-1 text-2xl font-semibold">{t.value}</dd>
            {t.delta && (
              <dd>
                <DeltaBadge delta={t.delta} periodText={periodText} />
              </dd>
            )}
            {t.hint && <dd className="mt-1 text-xs text-zinc-500">{t.hint}</dd>}
          </div>
        ))}
      </dl>

      <CustomerChart orders={metrics.orders} days={days} until={metrics.until} />

      <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
        <h3 className="text-sm font-medium">Mejores clientes del período</h3>
        {metrics.topCustomers.length === 0 ? (
          <p className="py-6 text-center text-sm text-zinc-500">Sin ventas con cliente identificado en este período</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-500">
                <tr>
                  <th className="py-1.5 font-medium">Cliente</th>
                  <th className="py-1.5 text-right font-medium">Compras</th>
                  <th className="py-1.5 text-right font-medium">Gastó ({currency})</th>
                  <th className="py-1.5 text-right font-medium">Compras totales</th>
                  <th className="py-1.5 pl-4 font-medium">Cliente desde</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 tabular-nums dark:divide-zinc-800">
                {metrics.topCustomers.map((cust) => (
                  <tr key={cust.alias}>
                    <td className="py-2 font-mono text-xs">
                      {cust.alias}
                      {cust.isNew && (
                        <span className="ml-2 rounded-full bg-violet-100 px-1.5 py-0.5 font-sans text-[10px] font-medium text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                          Nuevo
                        </span>
                      )}
                    </td>
                    <td className="py-2 text-right">{cust.orders}</td>
                    <td className="py-2 text-right">{formatUsdc(cust.spentUsdc)}</td>
                    <td className="py-2 text-right">{cust.lifetimeOrders}</td>
                    <td className="py-2 pl-4 whitespace-nowrap text-zinc-500">
                      {formatBusinessDate(cust.firstPurchaseAt)}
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
