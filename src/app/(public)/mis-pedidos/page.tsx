import type { Metadata } from 'next';
import Link from 'next/link';

import { T } from '@/lib/i18n/client';

import { SavedOrdersList } from './saved-orders-list';
import { BrandHeader } from '../brand-header';

export const metadata: Metadata = {
  title: 'Mis pedidos · VERTICE',
  robots: { index: false, follow: false },
};

export default function MisPedidosPage() {
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <BrandHeader />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-semibold"><T k="nav.myOrders" /></h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          <T k="saved.lead" />
        </p>
        <Link
          href="/mis-compras"
          className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50 p-4 text-sm hover:bg-violet-100 dark:border-violet-900 dark:bg-violet-950 dark:hover:bg-violet-900"
        >
          <span>
            <span className="font-medium text-violet-800 dark:text-violet-200"><T k="saved.otherDevice" /></span>
            <span className="block text-violet-700 dark:text-violet-300">
              <T k="saved.otherDeviceHint" />
            </span>
          </span>
          <span aria-hidden className="text-violet-600">→</span>
        </Link>
        <SavedOrdersList />
      </main>
    </div>
  );
}
