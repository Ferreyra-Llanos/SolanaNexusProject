import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache, Suspense } from 'react';

import { getPaymentCurrency } from '@/lib/solana';
import { createClient } from '@/lib/supabase/server';

import { NexWidget } from '../../nex-widget';
import { StoreFront } from './store-front';

/** Tienda + productos. `cache` evita consultar dos veces (metadata + página). */
const getStoreBySlug = cache(async (slug: string) => {
  const supabase = await createClient();

  const { data: store, error } = await supabase
    .from('stores')
    .select('id, name, slug, wallet_address, cover_image_url')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw error;
  if (!store) return null;

  const { data: products, error: productsError } = await supabase
    .from('products')
    .select('id, name, description, price_usdc, stock, image_url')
    .eq('store_id', store.id)
    .order('created_at', { ascending: true });
  if (productsError) throw productsError;

  return { store, products };
});

export async function generateMetadata(props: PageProps<'/tienda/[slug]'>): Promise<Metadata> {
  const { slug } = await props.params;
  const data = await getStoreBySlug(slug);
  if (!data) return { title: 'Tienda no encontrada · VERTICE' };
  return {
    title: `${data.store.name} · VERTICE`,
    description: `Catálogo de ${data.store.name}. Pagos con Solana Pay verificables on-chain.`,
  };
}

/**
 * Con `cacheComponents` (Next 16) la página no hace await: el slug y los datos
 * (stock en tiempo real, sin caché) se resuelven dentro del <Suspense>, así el
 * esqueleto se sirve al instante y el catálogo llega en streaming.
 */
export default function StorePage(props: PageProps<'/tienda/[slug]'>) {
  return (
    <Suspense fallback={<StoreSkeleton />}>
      <StoreContent params={props.params} />
    </Suspense>
  );
}

async function StoreContent({ params }: { params: PageProps<'/tienda/[slug]'>['params'] }) {
  const { slug } = await params;
  const data = await getStoreBySlug(slug);
  if (!data) notFound();

  return (
    <>
      <StoreFront
        store={{
          id: data.store.id,
          name: data.store.name,
          slug: data.store.slug,
          coverImageUrl: data.store.cover_image_url,
          acceptsPayments: Boolean(data.store.wallet_address),
        }}
        products={data.products}
        currency={getPaymentCurrency()}
      />
      <NexWidget storeSlug={data.store.slug} storeName={data.store.name} />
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
