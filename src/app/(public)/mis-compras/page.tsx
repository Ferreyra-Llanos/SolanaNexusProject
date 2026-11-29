import type { Metadata } from 'next';
import Link from 'next/link';

import { getPaymentCurrency } from '@/lib/solana';

import { T } from '@/lib/i18n/client';

import { PurchasesView } from './purchases-view';
import { BrandHeader } from '../brand-header';

export const metadata: Metadata = {
  title: 'Mis compras · VERTICE',
  robots: { index: false, follow: false },
};

export default function MisComprasPage() {
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <BrandHeader />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-semibold"><T k="nav.myPurchases" /></h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          <T k="purchases.lead" />{' '}
          <Link href="/mis-pedidos" className="text-violet-600 hover:underline">
            <T k="purchases.deviceLink" />
          </Link>
        </p>
        <PurchasesView currency={getPaymentCurrency()} />
      </main>
    </div>
  );
}
