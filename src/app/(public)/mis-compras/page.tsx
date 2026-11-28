import type { Metadata } from 'next';
import Link from 'next/link';

import { getPaymentCurrency } from '@/lib/solana';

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
        <h1 className="text-2xl font-semibold">Mis compras</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Todas tus compras pagadas, desde cualquier dispositivo, con la wallet con la que pagaste. No guardamos tu
          wallet: solo la usamos para buscar tus pedidos.{' '}
          <Link href="/mis-pedidos" className="text-violet-600 hover:underline">
            Ver los pedidos de este dispositivo
          </Link>
        </p>
        <PurchasesView currency={getPaymentCurrency()} />
      </main>
    </div>
  );
}
