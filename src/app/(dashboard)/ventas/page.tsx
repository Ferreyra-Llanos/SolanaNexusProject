import { ExternalLink, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import { Suspense } from 'react';

import { getSalesSummary } from '@/lib/analytics';
import { requireStore } from '@/lib/auth';
import { explorerTxUrl, formatUsdc, getPaymentCurrency } from '@/lib/solana';
import type { OrderStatus } from '@/types/database';

import { CopyButton } from './copy-button';

export const metadata: Metadata = { title: 'Ventas · EMPRENDECHAIN' };

const MAX_ORDERS = 100;

const STATUS_STYLES: Record<OrderStatus, { label: string; className: string }> = {
  PAID: { label: 'Pagada', className: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300' },
  PENDING: { label: 'Pendiente', className: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300' },
  FAILED: { label: 'Fallida', className: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300' },
};

export default function VentasPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Historial verificable de operaciones</h1>
        <p className="mt-1 flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <ShieldCheck className="size-4 text-emerald-600" aria-hidden />
          Cada venta pagada lleva el hash SHA-256 de la orden en el Memo de su transacción en Solana.
        </p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />}>
        <VentasContent />
      </Suspense>
    </div>
  );
}

async function VentasContent() {
  const { supabase, store } = await requireStore();
  const currency = getPaymentCurrency();

  const [summary, ordersResult] = await Promise.all([
    getSalesSummary(supabase, store.id, '30d'),
    supabase
      .from('orders')
      .select('*')
      .eq('store_id', store.id)
      .order('created_at', { ascending: false })
      .limit(MAX_ORDERS),
  ]);
  if (ordersResult.error) throw ordersResult.error;
  const orders = ordersResult.data;

  const stats = [
    { label: 'Ingresos (30 días)', value: `${formatUsdc(summary.revenueUsdc)} ${currency}` },
    { label: 'Ventas pagadas (30 días)', value: String(summary.salesCount) },
    { label: 'Ticket promedio', value: `${formatUsdc(summary.averageTicketUsdc)} ${currency}` },
  ];

  return (
    <>
      <dl className="grid gap-4 sm:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <dt className="text-sm text-zinc-500">{s.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{s.value}</dd>
          </div>
        ))}
      </dl>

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
              </li>
            );
          })}
        </ul>
      )}
      {orders.length === MAX_ORDERS && (
        <p className="text-center text-sm text-zinc-500">Mostrando las últimas {MAX_ORDERS} órdenes.</p>
      )}
    </>
  );
}
