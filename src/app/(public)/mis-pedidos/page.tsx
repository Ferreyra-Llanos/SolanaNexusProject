import type { Metadata } from 'next';
import Link from 'next/link';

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
        <h1 className="text-2xl font-semibold">Mis pedidos</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Los pedidos que hiciste desde este dispositivo. Se guardan solo en tu navegador: si cambias de dispositivo o
          borras los datos del navegador, usa el enlace del comprobante de cada pedido.
        </p>
        <Link
          href="/mis-compras"
          className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-violet-200 bg-violet-50 p-4 text-sm hover:bg-violet-100 dark:border-violet-900 dark:bg-violet-950 dark:hover:bg-violet-900"
        >
          <span>
            <span className="font-medium text-violet-800 dark:text-violet-200">¿Compraste desde otro dispositivo?</span>
            <span className="block text-violet-700 dark:text-violet-300">
              Conecta tu wallet en Mis compras para ver todos tus pedidos pagados.
            </span>
          </span>
          <span aria-hidden className="text-violet-600">→</span>
        </Link>
        <SavedOrdersList />
      </main>
    </div>
  );
}
