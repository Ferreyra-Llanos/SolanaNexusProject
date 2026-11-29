'use client';

import { ArrowUpRight, Check, Search, ShoppingBag, Store, WalletCards } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { useT } from '@/lib/i18n/client';
import type { MessageKey } from '@/lib/i18n/messages';

import { STORE_SEARCH_EVENT, syncStoreSearch } from './store-search';

export interface DirectoryStore {
  name: string;
  slug: string;
  description: string | null;
  coverImageUrl: string | null;
  acceptsPayments: boolean;
  productCount: number;
}

type Filter = 'all' | 'payments' | 'products';

/** Quita acentos y pasa a minúsculas para que "cafe" encuentre "Café". */
function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

const FILTERS: { id: Filter; label: MessageKey }[] = [
  { id: 'all', label: 'dir.filter.all' },
  { id: 'payments', label: 'dir.filter.payments' },
  { id: 'products', label: 'dir.filter.products' },
];

export function StoreDirectory({
  stores,
  total,
  page,
  pageCount,
  query: initialQuery,
}: {
  stores: DirectoryStore[];
  total: number;
  page: number;
  pageCount: number;
  query: string;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<Filter>('all');
  const t = useT();
  useEffect(() => {
    const handleSearch = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'string') setQuery(event.detail);
    };
    window.addEventListener(STORE_SEARCH_EVENT, handleSearch);
    return () => window.removeEventListener(STORE_SEARCH_EVENT, handleSearch);
  }, []);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    return stores.filter((store) => {
      const matchesQuery = !q || normalize(`${store.name} ${store.slug}`).includes(q);
      const matchesFilter = filter === 'all' || (filter === 'payments' ? store.acceptsPayments : store.productCount > 0);
      return matchesQuery && matchesFilter;
    });
  }, [filter, query, stores]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 rounded-[1.7rem] bg-[#24105b] p-4 text-white shadow-xl shadow-[#24105b]/10 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <form action="/tiendas" method="get" role="search" className="relative w-full sm:max-w-md">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-[#51456e]" aria-hidden />
          <label htmlFor="store-search" className="sr-only">{t('dir.searchLabel')}</label>
          <input
            id="store-search"
            name="q"
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              syncStoreSearch(event.target.value);
            }}
            placeholder={t('dir.searchPlaceholder')}
            className="w-full rounded-full border border-white/70 bg-white py-3 pr-4 pl-11 text-sm text-[#211541] outline-none placeholder:text-zinc-400 focus:ring-2 focus:ring-[#ff9a2f]"
          />
        </form>
        <p className="text-sm text-white/75" aria-live="polite">
          <span className="font-bold text-white">{filtered.length}</span> {t(total === 1 ? 'dir.count.one' : 'dir.count.other', { total })}
        </p>
      </div>

      <div className="flex flex-wrap gap-2" aria-label={t('dir.filterLabel')}>
        {FILTERS.map(({ id, label }) => {
          const active = filter === id;
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(id)}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold transition ${active ? 'bg-[#24105b] text-white shadow-md' : 'border border-[#24105b]/15 bg-white text-[#38265e] hover:border-[#f36f0b]/50 hover:bg-[#fff8ef]'}`}
            >
              {active && <Check className="size-3.5" aria-hidden />}{t(label)}
            </button>
          );
        })}
      </div>

      {stores.length === 0 ? (
        <div className="rounded-[1.7rem] border border-dashed border-[#24105b]/20 bg-white px-6 py-16 text-center">
          <Store className="mx-auto size-10 text-[#f36f0b]" aria-hidden />
          <h3 className="mt-4 text-lg font-bold text-[#24105b]">{t('dir.empty.title')}</h3>
          <p className="mt-1 text-sm text-zinc-600">{t('dir.empty.text')}</p>
          <Link href="/login" className="mt-5 inline-flex rounded-full bg-[#24105b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#392078]">{t('dir.empty.cta')}</Link>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-[1.7rem] border border-dashed border-[#24105b]/20 bg-white px-6 py-14 text-center">
          <Search className="mx-auto size-8 text-[#f36f0b]" aria-hidden />
          <p className="mt-3 font-semibold text-[#24105b]">{t('dir.none.title')}</p>
          <p className="mt-1 text-sm text-zinc-600">{t('dir.none.text')}</p>
          <button type="button" onClick={() => { setQuery(''); syncStoreSearch(''); setFilter('all'); }} className="mt-4 text-sm font-semibold text-[#6d42a4] underline underline-offset-4">{t('dir.none.clear')}</button>
        </div>
      ) : (
        <ul id="store-results" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((store, index) => (
            <li key={store.slug}>
              <Link
                href={`/tienda/${store.slug}`}
                className="group flex h-full min-h-56 flex-col overflow-hidden rounded-2xl border border-[#24105b]/10 bg-white shadow-sm transition duration-200 hover:-translate-y-1 hover:border-[#f36f0b]/40 hover:shadow-xl hover:shadow-[#24105b]/10"
              >
                <div className={`relative flex h-36 items-center justify-center overflow-hidden ${index % 3 === 0 ? 'bg-[linear-gradient(135deg,#ffe0ba,#ffad57)]' : index % 3 === 1 ? 'bg-[linear-gradient(135deg,#eee5ff,#c8b2f5)]' : 'bg-[linear-gradient(135deg,#e1f4ee,#a8dfce)]'}`}>
                  {store.coverImageUrl ? (
                    <Image src={store.coverImageUrl} alt="" fill unoptimized sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw" className="object-cover transition duration-300 group-hover:scale-105" />
                  ) : (
                    <>
                      <div className="absolute -right-4 -top-10 size-36 rounded-full border-[18px] border-white/25" />
                      <span className="flex size-[4.5rem] items-center justify-center rounded-[1.5rem] border-4 border-white/80 bg-[#24105b] text-3xl font-black text-white shadow-lg transition group-hover:rotate-[-5deg]">
                        {store.name.trim().charAt(0).toLocaleUpperCase() || <Store className="size-8" aria-hidden />}
                      </span>
                    </>
                  )}
                  <span className="absolute right-4 bottom-3 inline-flex items-center gap-1 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-bold text-[#38265e] shadow-sm">
                    <ShoppingBag className="size-3" aria-hidden /> {t(store.productCount === 1 ? 'dir.products.one' : 'dir.products.other', { count: store.productCount })}
                  </span>
                </div>
                <div className="flex flex-1 items-start justify-between gap-3 p-5">
                  <div className="min-w-0">
                    <h3 className="truncate text-lg font-bold text-[#24105b] group-hover:text-[#6d42a4]">{store.name}</h3>
                    {store.description && <p className="mt-1 line-clamp-2 text-sm leading-5 text-[#625671]">{store.description}</p>}
                    <p className={`mt-3 inline-flex items-center gap-1.5 text-xs font-semibold ${store.acceptsPayments ? 'text-emerald-700' : 'text-amber-700'}`}>
                      {store.acceptsPayments ? <><WalletCards className="size-3.5" aria-hidden /> {t('dir.acceptsPayments')}</> : t('dir.noPayments')}
                    </p>
                  </div>
                  <span className="mt-1 flex size-9 shrink-0 items-center justify-center rounded-full bg-[#f5f0fb] text-[#38265e] transition group-hover:bg-[#24105b] group-hover:text-white">
                    <ArrowUpRight className="size-4" aria-hidden />
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pageCount > 1 && (
        <nav aria-label={t('dir.pagesLabel')} className="flex flex-wrap items-center justify-center gap-3 pt-2">
          {page > 1 ? (
            <Link href={pageHref(page - 1, query)} className="rounded-full border border-[#24105b]/20 bg-white px-4 py-2 text-sm font-semibold text-[#38265e] hover:bg-[#fff8ef]">{t('common.prev')}</Link>
          ) : <span className="rounded-full border border-[#24105b]/10 px-4 py-2 text-sm text-zinc-400">{t('common.prev')}</span>}
          <span className="text-sm text-zinc-600">{t('common.pageOf', { page, pageCount })}</span>
          {page < pageCount ? (
            <Link href={pageHref(page + 1, query)} className="rounded-full border border-[#24105b]/20 bg-white px-4 py-2 text-sm font-semibold text-[#38265e] hover:bg-[#fff8ef]">{t('common.next')}</Link>
          ) : <span className="rounded-full border border-[#24105b]/10 px-4 py-2 text-sm text-zinc-400">{t('common.next')}</span>}
        </nav>
      )}
    </div>
  );
}

function pageHref(page: number, query: string) {
  const params = new URLSearchParams({ page: String(page) });
  if (query.trim()) params.set('q', query.trim());
  return `/tiendas?${params.toString()}`;
}
