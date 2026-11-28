import type { Metadata } from 'next';
import Link from 'next/link';

import { getPaymentCurrency } from '@/lib/solana';

import { PurchasesView } from './purchases-view';

export const metadata: Metadata = {
  title: 'Mis compras · EMPRENDECHAIN',
  robots: { index: false, follow: false },
};

export default function MisComprasPage() {
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3">
          <Link href="/" className="text-sm font-bold tracking-wide text-violet-600">
            EMPRENDECHAIN
          </Link>
          <Link href="/tiendas" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">
            Explorar tiendas
          </Link>
        </div>
      </header>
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
