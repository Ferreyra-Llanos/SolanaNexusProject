import { Download, ExternalLink, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';

import { DASHBOARD_RANGES, getCustomerMetrics, getSalesDashboard, type DashboardRange } from '@/lib/analytics';
import { requireStore } from '@/lib/auth';
import { LocalDateTime, T } from '@/lib/i18n/client';
import type { MessageKey } from '@/lib/i18n/messages';
import { customerAlias } from '@/lib/customer-alias';
import { expireStalePendingOrders } from '@/lib/order-expiry';
import { explorerAddressUrl, explorerTxUrl, formatUsdc, getPaymentCurrency } from '@/lib/solana';
import type { OrderStatus } from '@/types/database';

import { CopyButton } from './copy-button';
import { CustomerInsights } from './customer-insights';
import { InventoryHealth, KpiRow, ProductRanking } from './insights';
import { SalesTimeCharts } from './sales-time-charts';

export const metadata: Metadata = { title: 'Ventas · VERTICE' };

const ORDERS_PER_PAGE = 25;
const DEFAULT_RANGE: DashboardRange = 30;

const STATUS_STYLES: Record<OrderStatus, { label: MessageKey; className: string }> = {
  PAID: { label: 'sales.status.paid', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  PENDING: { label: 'sales.status.pending', className: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  FAILED: { label: 'sales.status.failed', className: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' },
};

function parseRange(value: string | string[] | undefined): DashboardRange {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return (DASHBOARD_RANGES as readonly number[]).includes(n) ? (n as DashboardRange) : DEFAULT_RANGE;
}

function parsePage(value: string | string[] | undefined): number {
  const page = Number(Array.isArray(value) ? value[0] : value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

export default function VentasPage(props: PageProps<'/ventas'>) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold"><T k="dash.nav.sales" /></h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          <T k="sales.lead" />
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
            <T k="sales.days" vars={{ days }} />
          </Link>
        );
      })}
    </nav>
  );
}

async function VentasContent({ searchParams }: { searchParams: PageProps<'/ventas'>['searchParams'] }) {
  const params = await searchParams;
  const range = parseRange(params.dias);
  const requestedPage = parsePage(params.page);
  const { supabase, store } = await requireStore();
  await expireStalePendingOrders();
  const currency = getPaymentCurrency();

  const [dashboard, customers, orderCountResult] = await Promise.all([
    getSalesDashboard(supabase, store.id, range),
    getCustomerMetrics(supabase, store.id, range),
    supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .eq('store_id', store.id),
  ]);
  if (orderCountResult.error) throw orderCountResult.error;
  const totalOrders = orderCountResult.count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalOrders / ORDERS_PER_PAGE));
  const page = Math.min(requestedPage, totalPages);
  const ordersResult = await supabase
    .from('orders')
    .select('*')
    .eq('store_id', store.id)
    .order('created_at', { ascending: false })
    .range((page - 1) * ORDERS_PER_PAGE, page * ORDERS_PER_PAGE - 1);
  if (ordersResult.error) throw ordersResult.error;
  const orders = ordersResult.data;

  return (
    <>
      {/* Un solo filtro, arriba: afecta a todos los indicadores y gráficos. */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <RangeFilter active={range} />
        <a
          href={`/api/ventas/export?dias=${range}`}
          className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
        >
          <Download className="size-4" aria-hidden />
          <T k="sales.csv" />
        </a>
      </div>

      <KpiRow dashboard={dashboard} currency={currency} />
      <SalesTimeCharts sales={dashboard.sales} days={dashboard.days} until={dashboard.until} currency={currency} />
      <ProductRanking dashboard={dashboard} currency={currency} />
      <InventoryHealth dashboard={dashboard} />
      <CustomerInsights metrics={customers} currency={currency} />

      <section className="space-y-3 pt-4">
        <div>
          <h2 className="text-xl font-semibold"><T k="sales.history" /></h2>
          <p className="mt-1 flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <ShieldCheck className="size-4 text-emerald-600" aria-hidden />
            <T k="sales.historyHint" />
          </p>
        </div>

        {orders.length === 0 ? (
          <p className="rounded-xl border border-zinc-200 bg-white p-8 text-center text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
            <T k="sales.empty" vars={{ slug: store.slug }} />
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
                        <T k={status.label} />
                      </span>
                      <time dateTime={date.toISOString()} className="text-sm text-zinc-500">
                        <LocalDateTime value={date} />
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
                      <T k="sales.audit" /> <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  )}
                  {order.status === 'PAID' && order.receipt_address && (
                    <a
                      href={explorerAddressUrl(order.receipt_address)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 ml-0 flex w-fit items-center gap-1 text-sm font-medium text-emerald-600 hover:underline sm:mt-3 sm:ml-4 sm:inline-flex"
                    >
                      <T k="sales.receipt" /> <ExternalLink className="size-3.5" aria-hidden />
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {totalPages > 1 && (
          <nav aria-label="Páginas del historial de ventas" className="flex items-center justify-center gap-3">
            {page > 1 ? (
              <Link href={`/ventas?dias=${range}&page=${page - 1}`} className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
                <T k="common.prev" />
              </Link>
            ) : <span className="rounded-full border border-zinc-200 px-4 py-2 text-sm text-zinc-400 dark:border-zinc-800"><T k="common.prev" /></span>}
            <span className="text-sm text-zinc-500"><T k="sales.pageInfo" vars={{ page, totalPages, totalOrders }} /></span>
            {page < totalPages ? (
              <Link href={`/ventas?dias=${range}&page=${page + 1}`} className="rounded-full border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
                <T k="common.next" />
              </Link>
            ) : <span className="rounded-full border border-zinc-200 px-4 py-2 text-sm text-zinc-400 dark:border-zinc-800"><T k="common.next" /></span>}
          </nav>
        )}
      </section>
    </>
  );
}
