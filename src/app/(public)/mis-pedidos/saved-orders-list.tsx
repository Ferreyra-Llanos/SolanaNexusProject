'use client';

import { ChevronRight, ReceiptText, Trash } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useSyncExternalStore } from 'react';

import { formatBusinessDateTime } from '@/lib/business-time';
import { useLocale, useT } from '@/lib/i18n/client';
import { readSavedOrders, removeSavedOrder, savedOrdersSnapshot, subscribeSavedOrders } from '@/lib/my-orders';
import { formatUsdc } from '@/lib/solana';

export function SavedOrdersList() {
  // En el servidor no hay localStorage: se renderiza vacío y el navegador lo completa.
  const snapshot = useSyncExternalStore(subscribeSavedOrders, savedOrdersSnapshot, () => null);
  const orders = useMemo(() => (snapshot === null ? null : readSavedOrders()), [snapshot]);
  const t = useT();
  const locale = useLocale();

  if (orders === null) {
    return <div className="mt-6 h-40 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" aria-busy="true" />;
  }

  if (orders.length === 0) {
    return (
      <div className="mt-6 rounded-xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
        <ReceiptText className="mx-auto size-8 text-zinc-400" aria-hidden />
        <p className="mt-2 text-zinc-500">{t('saved.empty')}</p>
        <Link href="/tiendas" className="mt-3 inline-block text-sm font-medium text-violet-600 hover:underline">
          {t('nav.explore')}
        </Link>
      </div>
    );
  }

  return (
    <ul className="mt-6 divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
      {orders.map((o) => (
        <li key={o.orderId} className="flex items-center gap-2">
          <Link
            href={`/pedido/${o.orderId}`}
            className="flex min-w-0 flex-1 items-center gap-3 p-4 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{o.storeName}</p>
              <p className="text-sm text-zinc-500">
                {formatBusinessDateTime(o.createdAt, 'medium', locale)} · {t('saved.order')} {o.orderId.slice(0, 8)}
              </p>
            </div>
            <span className="shrink-0 text-sm font-semibold tabular-nums">
              {formatUsdc(o.totalUsdc)} {o.currency}
            </span>
            <ChevronRight className="size-4 shrink-0 text-zinc-400" aria-hidden />
          </Link>
          <button
            type="button"
            onClick={() => removeSavedOrder(o.orderId)}
            aria-label={t('saved.removeAria', { id: o.orderId.slice(0, 8) })}
            title={t('saved.removeTitle')}
            className="mr-2 rounded-lg p-2 text-zinc-400 hover:bg-zinc-100 hover:text-red-600 dark:hover:bg-zinc-800"
          >
            <Trash className="size-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}
