import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { ArrowDown, ArrowRight, BadgeCheck, Bot, CreditCard, ReceiptText, ShoppingBag, Store } from 'lucide-react';

import { createClient } from '@/lib/supabase/server';

import { NexWidget } from '../nex-widget';
import { StoreDirectory, type DirectoryStore } from './store-directory';
import { StoreSearchInput } from './store-search-input';

export const metadata: Metadata = {
  title: 'Explorar tiendas · VERTICE',
  description: 'Descubre emprendimientos y pymes que cobran con Solana Pay.',
};

const STORES_PER_PAGE = 24;

function parsePage(value: string | string[] | undefined) {
  const page = Number(Array.isArray(value) ? value[0] : value);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
}

function cleanSearch(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] ?? '' : value ?? '';
  return raw.replace(/[%,_*()\\"':.]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

export default function TiendasPage(props: PageProps<'/tiendas'>) {
  return (
    <div className="min-h-screen overflow-hidden bg-[#fffdfb] text-[#211541]">
      <header className="bg-[#24105b] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-4 lg:px-8">
          <Link href="/tiendas" className="text-3xl font-black tracking-tight text-[#ff8a16] sm:text-5xl">
            VERTICE
          </Link>
                <Suspense fallback={<div className="h-10 min-w-56 flex-1 animate-pulse rounded-full bg-white/80 sm:max-w-md" />}>
                  <DirectorySearch searchParams={props.searchParams} />
                </Suspense>
          <nav aria-label="Navegación principal" className="flex items-center gap-4 text-sm font-medium sm:gap-6">
            <Link href="/mis-pedidos" className="inline-flex items-center gap-2 hover:text-[#ffb45e]">
              <ReceiptText className="size-4" aria-hidden /> <span className="hidden sm:inline">Mis pedidos</span>
            </Link>
            <Link href="/login" className="inline-flex items-center gap-2 hover:text-[#ffb45e]">
              <Store className="size-4" aria-hidden /> <span className="hidden sm:inline">Vender</span>
            </Link>
          </nav>
        </div>
        <nav aria-label="Secciones" className="border-t border-white/10">
          <div className="mx-auto flex max-w-7xl items-center gap-8 overflow-x-auto px-5 py-3 text-xs font-bold uppercase tracking-wide text-white/90 lg:px-8">
            <a href="#catalogo" className="whitespace-nowrap hover:text-[#ffb45e]">Explorar tiendas</a>
            <a href="#como-funciona" className="whitespace-nowrap hover:text-[#ffb45e]">Pagos protegidos</a>
            <a href="#como-funciona" className="whitespace-nowrap hover:text-[#ffb45e]">Solana Pay</a>
            <a href="#nex" className="whitespace-nowrap hover:text-[#ffb45e]">Asistente Nex</a>
          </div>
        </nav>
      </header>

      <main>
        <section className="relative isolate bg-[linear-gradient(180deg,#ffad57_0%,#ffe4c7_48%,#fffdfb_82%)]">
          <div className="mx-auto grid min-h-[430px] max-w-7xl items-center gap-8 px-5 py-14 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:px-8">
            <div className="relative z-10 max-w-2xl">
              <p className="inline-flex items-center gap-2 rounded-full border border-[#24105b]/15 bg-white/70 px-3 py-1.5 text-xs font-bold uppercase tracking-[0.16em] text-[#492c7c]">
                <ShoppingBag className="size-3.5" aria-hidden /> Comercio local, conectado
              </p>
              <h1 className="mt-5 text-4xl font-black leading-[1.02] tracking-tight text-[#24105b] sm:text-6xl">
                Encontrá algo <span className="text-[#f36f0b]">único.</span>
                <br />Comprá directo.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-7 text-[#44375d] sm:text-lg">
                Explora tiendas de emprendedores y pymes. Descubre sus catálogos y paga con Solana Pay, con cada operación verificable.
              </p>
              <a href="#catalogo" className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#24105b] px-6 py-3 font-semibold text-white shadow-lg shadow-[#24105b]/20 transition hover:bg-[#392078]">
                Explorar tiendas <ArrowRight className="size-4" aria-hidden />
              </a>
            </div>

            <div className="relative mx-auto flex h-64 w-full max-w-lg items-center justify-center sm:h-80" aria-hidden="true">
              <div className="absolute right-10 top-5 size-56 rounded-full bg-[#ff8a16]/35 blur-2xl sm:size-72" />
              <div className="absolute right-5 top-10 h-48 w-64 rotate-[-8deg] rounded-[2rem] border-2 border-[#24105b]/20 bg-white/45 shadow-xl backdrop-blur-sm sm:right-12 sm:h-56 sm:w-80" />
              <div className="absolute bottom-8 left-2 rounded-2xl bg-[#ff7300] px-5 py-3 text-4xl font-black leading-none tracking-tight text-[#171018] shadow-lg sm:left-0 sm:px-7 sm:py-4 sm:text-6xl">
                HECHO<br />CERCA
              </div>
              <div className="absolute right-8 top-6 flex size-24 rotate-[9deg] items-center justify-center rounded-[1.7rem] border-[5px] border-[#24105b] bg-white shadow-2xl sm:right-14 sm:top-4 sm:size-32">
                <Store className="size-12 text-[#f36f0b] sm:size-16" strokeWidth={1.6} />
              </div>
              <div className="absolute bottom-5 right-5 rounded-xl bg-white px-4 py-3 shadow-xl sm:right-3">
                <div className="flex items-center gap-2 text-sm font-bold text-[#24105b]"><BadgeCheck className="size-5 text-emerald-600" /> Pago verificable</div>
                <p className="mt-1 pl-7 text-xs text-zinc-500">En Solana</p>
              </div>
            </div>
          </div>
          <a href="#como-funciona" aria-label="Ver beneficios" className="mx-auto mb-5 flex size-11 items-center justify-center rounded-full border-2 border-[#24105b] text-[#24105b] transition hover:bg-[#24105b] hover:text-white">
            <ArrowDown className="size-5" aria-hidden />
          </a>
        </section>

        <section id="como-funciona" className="mx-auto grid max-w-6xl gap-4 px-5 py-10 sm:grid-cols-3 lg:px-8">
          <Benefit icon={<ShoppingBag className="size-8" strokeWidth={1.5} />} title="Compra directo" text="Explora el catálogo y contacta con cada emprendimiento desde su tienda." />
          <Benefit icon={<CreditCard className="size-8" strokeWidth={1.5} />} title="Pagos con Solana Pay" text="Paga con tu wallet en SOL o USDC de Devnet, según lo que acepte la tienda." />
          <Benefit icon={<BadgeCheck className="size-8" strokeWidth={1.5} />} title="Compras verificables" text="Cada pago confirmado queda vinculado a una orden y puede consultarse on-chain." />
        </section>

        <section id="catalogo" className="bg-[linear-gradient(180deg,#fffdfb_0%,#fff6eb_100%)] px-5 py-12 sm:py-16 lg:px-8">
          <div className="mx-auto max-w-7xl">
            <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#f36f0b]">Hecho por emprendedores</p>
                <h2 className="mt-2 text-3xl font-black tracking-tight text-[#24105b] sm:text-4xl">Explorá las tiendas</h2>
                <p className="mt-2 text-sm text-zinc-600 sm:text-base">Encontrá tu próximo favorito entre los comercios de la comunidad.</p>
              </div>
            </div>
            <Suspense fallback={<DirectorySkeleton />}>
              <DirectoryContent searchParams={props.searchParams} />
            </Suspense>
          </div>
        </section>

        <section id="nex" className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-5 px-5 py-12 sm:flex-row lg:px-8">
          <div className="flex items-start gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#24105b] text-white"><Bot className="size-6" aria-hidden /></span>
            <div><h2 className="text-xl font-bold text-[#24105b]">¿No sabes qué buscar? Pregúntale a Nex</h2><p className="mt-1 text-sm text-zinc-600">Te ayuda a encontrar productos y tiendas en el catálogo.</p></div>
          </div>
          <span className="rounded-full bg-[#fff0df] px-4 py-2 text-sm font-medium text-[#80410d]">Asistente de compras con IA</span>
        </section>
      </main>

      <footer className="bg-[#24105b] text-white">
        <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 sm:grid-cols-3 lg:px-8">
          <div><Link href="/tiendas" className="text-xl font-black text-[#ff9a2f]">VERTICE</Link><p className="mt-3 max-w-xs text-sm leading-6 text-white/70">Catálogos y pagos digitales para emprendedores y pymes.</p></div>
          <div><h2 className="font-bold">Explora</h2><div className="mt-3 grid gap-2 text-sm text-white/75"><a href="#catalogo" className="hover:text-white">Tiendas</a><Link href="/mis-pedidos" className="hover:text-white">Mis pedidos</Link><Link href="/mis-compras" className="hover:text-white">Mis compras</Link></div></div>
          <div><h2 className="font-bold">Vende con nosotros</h2><div className="mt-3 grid gap-2 text-sm text-white/75"><Link href="/login" className="hover:text-white">Crear mi tienda</Link><Link href="/login" className="hover:text-white">Ingresar al panel</Link><a href="#como-funciona" className="hover:text-white">Cómo funcionan los pagos</a></div></div>
        </div>
        <div className="border-t border-white/10 px-5 py-4 text-center text-xs text-white/55">Vertice · Construido sobre Solana</div>
      </footer>
      <NexWidget />
    </div>
  );
}

async function DirectorySearch({ searchParams }: { searchParams: PageProps<'/tiendas'>['searchParams'] }) {
  const params = await searchParams;
  const initialQuery = cleanSearch(params.q);
  return <StoreSearchInput key={initialQuery} initialQuery={initialQuery} />;
}

function Benefit({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return (
    <article className="rounded-[1.7rem] bg-[#24105b] px-6 py-5 text-white shadow-lg shadow-[#24105b]/10">
      <span className="flex size-12 items-center justify-center rounded-xl bg-white/10 text-[#ffaf55]">{icon}</span>
      <h2 className="mt-4 font-bold">{title}</h2>
      <p className="mt-1 text-sm leading-5 text-white/75">{text}</p>
    </article>
  );
}

async function DirectoryContent({ searchParams }: { searchParams: PageProps<'/tiendas'>['searchParams'] }) {
  const params = await searchParams;
  const query = cleanSearch(params.q);
  const requestedPage = parsePage(params.page);
  const supabase = await createClient();
  const fetchPage = (page: number) => {
    let request = supabase
      .from('stores')
      .select('name, slug, description, wallet_address, cover_image_url, products(count)', { count: 'exact' })
      .order('created_at', { ascending: false });
    if (query.length >= 2) request = request.or(`name.ilike.%${query}%,slug.ilike.%${query}%`);
    return request.range((page - 1) * STORES_PER_PAGE, page * STORES_PER_PAGE - 1);
  };

  let result = await fetchPage(requestedPage);
  if (result.error) throw result.error;
  const total = result.count ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / STORES_PER_PAGE));
  const page = Math.min(requestedPage, pageCount);
  if (page !== requestedPage) {
    result = await fetchPage(page);
    if (result.error) throw result.error;
  }

  const stores: DirectoryStore[] = result.data.map((s) => ({
    name: s.name,
    slug: s.slug,
    description: s.description,
    coverImageUrl: s.cover_image_url,
    acceptsPayments: Boolean(s.wallet_address),
    productCount: s.products[0]?.count ?? 0,
  }));

  return <StoreDirectory key={query} stores={stores} total={total} page={page} pageCount={pageCount} query={query} />;
}

function DirectorySkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Cargando tiendas">
      <div className="h-12 max-w-xl animate-pulse rounded-full bg-[#24105b]/10" />
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-52 animate-pulse rounded-[1.7rem] bg-[#24105b]/10" />)}
      </div>
    </div>
  );
}
