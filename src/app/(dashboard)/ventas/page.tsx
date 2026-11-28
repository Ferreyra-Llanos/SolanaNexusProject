import { ExternalLink, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';

import { DASHBOARD_RANGES, getCustomerMetrics, getSalesDashboard, type DashboardRange } from '@/lib/analytics';
import { requireStore } from '@/lib/auth';
import { customerAlias } from '@/lib/customer-alias';
import { explorerAddressUrl, explorerTxUrl, formatUsdc, getPaymentCurrency } from '@/lib/solana';
import type { OrderStatus } from '@/types/database';

import { CopyButton } from './copy-button';
import { CustomerInsights } from './customer-insights';
import { InventoryHealth, KpiRow, ProductRanking } from './insights';
import { SalesTimeCharts } from './sales-time-charts';

export const metadata: Metadata = { title: 'Ventas · EMPRENDECHAIN' };

const MAX_ORDERS = 100;
const DEFAULT_RANGE: DashboardRange = 30;

const STATUS_STYLES: Record<OrderStatus, { label: string; className: string }> = {
  PAID: { label: 'Pagada', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  PENDING: { label: 'Pendiente', className: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  FAILED: { label: 'Fallida', className: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' },
};

function parseRange(value: string | string[] | undefined): DashboardRange {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return (DASHBOARD_RANGES as readonly number[]).includes(n) ? (n as DashboardRange) : DEFAULT_RANGE;
}

export default function VentasPage(props: PageProps<'/ventas'>) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Ventas</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Rendimiento de tu tienda e historial verificable de operaciones.
        </p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />}>
        <VentasContent searchParams={props.searchParams} />
      </Suspense>
    </div>
  );
}

function RangeFilter({ active }: { active: DashboardRange }) {
  return (
    <nav aria-label="Período" className="inline-flex rounded-lg border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
      {DASHBOARD_RANGES.map((days) => {
        const isActive = days === active;
        return (
          <Link
            key={days}
            href={`/ventas?dias=${days}`}
            scroll={false}
            aria-current={isActive ? 'page' : undefined}
            className={`rounded-md px-3 py-1.5 text-sm font-medium ${
              isActive
                ? 'bg-violet-600 text-white'
                : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
            }`}
          >
            {days} días
          </Link>
        );
      })}
    </nav>
  );
}

async function VentasContent({ searchParams }: { searchParams: PageProps<'/ventas'>['searchParams'] }) {
  const range = parseRange((await searchParams).dias);
  const { supabase, store } = await requireStore();
  const currency = getPaymentCurrency();

  const [dashboard, customers, ordersResult] = await Promise.all([
    getSalesDashboard(supabase, store.id, range),
    getCustomerMetrics(supabase, store.id, range),
    supabase
      .from('orders')
      .select('*')
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })
      .limit(MAX_ORDERS),
  ]);
  if (ordersResult.error) throw ordersResult.error;
  const orders = ordersResult.data;

  return (
    <>
      {/* Un solo filtro, arriba: afecta a todos los indicadores y gráficos. */}
      <RangeFilter active={range} />

      <KpiRow dashboard={dashboard} currency={currency} />
      <SalesTimeCharts sales={dashboard.sales} days={dashboard.days} until={dashboard.until} currency={currency} />
      <ProductRanking dashboard={dashboard} currency={currency} />
      <InventoryHealth dashboard={dashboard} />
      <CustomerInsights metrics={customers} currency={currency} />

      <section className="space-y-3 pt-4">
        <div>
          <h2 className="text-xl font-semibold">Historial verificable de operaciones</h2>
          <p className="mt-1 flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <ShieldCheck className="size-4 text-emerald-600" aria-hidden />
            Cada venta pagada lleva el hash SHA-256 de la orden en el Memo de su transacción en Solana.
          </p>
        </div>

        {orders.length === 0 ? (
          <p className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
            Aún no hay órdenes. Comparte tu tienda en /tienda/{store.slug}.
          </p>
        ) : (
          <ul className="space-y-3">
            {orders.map((order) => {
              const status = STATUS_STYLES[order.status];
              const date = new Date(order.paid_at ?? order.created_at);
              return (
                <li
                  key={order.id}
                  className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${status.className}`}>
                        {status.label}
                      </span>
                      <time dateTime={date.toISOString()} className="text-sm text-zinc-500">
                        {date.toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC
                      </time>
                    </div>
                    <p className="font-semibold tabular-nums">
                      {formatUsdc(order.total_usdc)} {currency}
                    </p>
                  </div>

                  <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                    {order.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}
                    {order.customer_ref && (
                      <span className="ml-2 font-mono text-xs text-zinc-500">· {customerAlias(order.customer_ref)}</span>
                    )}
                  </p>

                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-zinc-50 p-2 dark:bg-zinc-950">
                    <span className="text-xs text-zinc-500">order_hash</span>
                    <code className="min-w-0 flex-1 truncate font-mono text-xs" title={order.order_hash}>
                      {order.order_hash}
                    </code>
                    <CopyButton value={order.order_hash} />
                  </div>

                  {order.status === 'PAID' && order.tx_signature && (
                    <a
                      href={explorerTxUrl(order.tx_signature)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-violet-600 hover:underline"
                    >
                      Auditar transacción y memo en Solana Explorer <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  )}
                  {order.status === 'PAID' && order.receipt_address && (
                    <a
                      href={explorerAddressUrl(order.receipt_address)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 ml-0 flex w-fit items-center gap-1 text-sm font-medium text-emerald-600 hover:underline sm:mt-3 sm:ml-4 sm:inline-flex"
                    >
                      Recibo on-chain (programa EmprendeChain) <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {orders.length === MAX_ORDERS && (
          <p className="text-center text-sm text-zinc-500">Mostrando las últimas {MAX_ORDERS} órdenes.</p>
        )}
      </section>
    </>
  );
}
