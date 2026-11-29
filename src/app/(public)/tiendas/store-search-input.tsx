'use client';

import { Search } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useT } from '@/lib/i18n/client';

import { STORE_SEARCH_EVENT, syncStoreSearch } from './store-search';

export function StoreSearchInput({ initialQuery }: { initialQuery: string }) {
  const [query, setQuery] = useState(initialQuery);
  const t = useT();

  useEffect(() => {
    const handleSearch = (event: Event) => {
      if (event instanceof CustomEvent && typeof event.detail === 'string') setQuery(event.detail);
    };
    window.addEventListener(STORE_SEARCH_EVENT, handleSearch);
    return () => window.removeEventListener(STORE_SEARCH_EVENT, handleSearch);
  }, []);

  return (
    <form action="/tiendas" method="get" role="search" className="relative min-w-56 flex-1 sm:max-w-md">
      <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-[#24105b]" aria-hidden />
      <label htmlFor="store-search-top" className="sr-only">{t('dir.searchLabel')}</label>
      <input
        id="store-search-top"
        name="q"
        type="search"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          syncStoreSearch(event.target.value);
        }}
        placeholder={t('dir.searchTopPlaceholder')}
        className="w-full rounded-full border border-white/70 bg-white py-2.5 pr-4 pl-11 text-sm text-[#211541] shadow-inner outline-none placeholder:text-zinc-400 focus:ring-2 focus:ring-[#ff9a2f]"
      />
    </form>
  );
}
