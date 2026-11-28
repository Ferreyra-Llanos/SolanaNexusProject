import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';

import { createClient } from '@/lib/supabase/server';

import { NexWidget } from '../nex-widget';
import { StoreDirectory, type DirectoryStore } from './store-directory';

export const metadata: Metadata = {
  title: 'Explorar tiendas · EMPRENDECHAIN',
  description: 'Descubre emprendimientos y pymes que cobran con Solana Pay.',
};

const MAX_STORES = 500;

export default function TiendasPage() {
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link href="/" className="text-sm font-bold tracking-wide text-violet-600">
            EMPRENDECHAIN
          </Link>
          <div className="flex items-center gap-4 text-sm">
            <Link href="/mis-pedidos" className="text-zinc-600 hover:underline dark:text-zinc-400">
              Mis pedidos
            </Link>
            <Link href="/login" className="hidden text-zinc-600 hover:underline sm:inline dark:text-zinc-400">
              ¿Tienes un emprendimiento? Crea tu tienda
            </Link>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <h1 className="text-3xl font-bold">Explorar tiendas</h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          Emprendimientos que cobran con Solana Pay. Cada compra queda registrada on-chain.
        </p>
        <Suspense fallback={<DirectorySkeleton />}>
          <DirectoryContent />
        </Suspense>
      </main>
      <NexWidget />
    </div>
  );
}

async function DirectoryContent() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('stores')
    .select('name, slug, wallet_address, products(count)')
    .order('created_at', { ascending: false })
    .limit(MAX_STORES);
  if (error) throw error;

  const stores: DirectoryStore[] = data.map((s) => ({
    name: s.name,
    slug: s.slug,
    acceptsPayments: Boolean(s.wallet_address),
    productCount: s.products[0]?.count ?? 0,
  }));

  return <StoreDirectory stores={stores} />;
}

function DirectorySkeleton() {
  return (
    <div className="mt-6 space-y-6" aria-busy="true" aria-label="Cargando tiendas">
      <div className="h-11 max-w-md animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
        ))}
      </div>
    </div>
  );
}
