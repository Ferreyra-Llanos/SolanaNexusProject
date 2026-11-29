import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache, Suspense } from 'react';

import { getPaymentCurrency } from '@/lib/solana';
import { createClient } from '@/lib/supabase/server';

import { NexWidget } from '../../nex-widget';
import { StoreFront } from './store-front';

// Necesitamos validar el slug antes de iniciar el streaming para emitir un 404 real.
export const instant = false;

/** Tienda. `cache` evita consultar dos veces (metadata + página). */
const getStoreBySlug = cache(async (slug: string) => {
  const supabase = await createClient();

  const { data: store, error } = await supabase
    .from('stores')
    .select('id, name, slug, wallet_address, cover_image_url')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw error;
  if (!store) return null;

  return store;
});

const getProductsByStoreId = cache(async (storeId: string) => {
  const supabase = await createClient();
  const { data: products, error } = await supabase
    .from('products')
    .select('id, name, description, price_usdc, stock, image_url')
    .eq('store_id', storeId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return products;
});

export async function generateMetadata(props: PageProps<'/tienda/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  const data = await getStoreBySlug(slug);
  if (!data) return { title: 'Tienda no encontrada · VERTICE' };
  return {
    title: `${data.name} · VERTICE`,
    description: `Catálogo de ${data.name}. Pagos con Solana Pay verificables on-chain.`,
  };
}

/**
 * Se resuelve la tienda antes de abrir el límite de streaming para que una tienda
 * inexistente devuelva HTTP 404. El catálogo sigue cargando dentro de Suspense.
 */
export default async function StorePage(props: PageProps<'/tienda/[slug]'>) {
  const { slug } = await props.params;
  const store = await getStoreBySlug(slug);
  if (!store) notFound();

  return (
    <Suspense fallback={<StoreSkeleton />}>
      <StoreContent store={store} />
    </Suspense>
  );
}

async function StoreContent({ store }: { store: NonNullable<Awaited<ReturnType<typeof getStoreBySlug>>> }) {
  const products = await getProductsByStoreId(store.id);

  return (
    <>
      <StoreFront
        store={{
          id: store.id,
          name: store.name,
          slug: store.slug,
          coverImageUrl: store.cover_image_url,
          acceptsPayments: Boolean(store.wallet_address),
        }}
        products={products}
        currency={getPaymentCurrency()}
      />
      <NexWidget storeSlug={store.slug} storeName={store.name} />
    </>
  );
}

function StoreSkeleton() {
  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950" aria-busy="true" aria-label="Cargando tienda">
      <div className="h-[57px] border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-4 px-4 py-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="h-80 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />
        ))}
      </div>
    </div>
  );
}
