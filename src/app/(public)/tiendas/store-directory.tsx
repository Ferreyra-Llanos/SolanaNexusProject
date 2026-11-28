'use client';

import { Search, Store } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

export interface DirectoryStore {
  name: string;
  slug: string;
  acceptsPayments: boolean;
  productCount: number;
}

/** Quita acentos y pasa a minúsculas para que "cafe" encuentre "Café". */
function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

export function StoreDirectory({ stores }: { stores: DirectoryStore[] }) {
  const [query, setQuery] = useState('');
  const q = normalize(query.trim());
  const filtered = q ? stores.filter((s) => normalize(`${s.name} ${s.slug}`).includes(q)) : stores;

  return (
    <div className="mt-6 space-y-6">
      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400" aria-hidden />
        <label htmlFor="store-search" className="sr-only">
          Buscar tiendas
        </label>
        <input
          id="store-search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre…"
          className="w-full rounded-lg border border-zinc-300 bg-white py-2.5 pr-3 pl-9 dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      {stores.length === 0 ? (
        <p className="py-16 text-center text-zinc-500">Todavía no hay tiendas publicadas.</p>
      ) : filtered.length === 0 ? (
        <p className="py-16 text-center text-zinc-500">Ninguna tienda coincide con “{query}”.</p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((store) => (
            <li key={store.slug}>
              <Link
                href={`/tienda/${store.slug}`}
                className="flex h-full items-center gap-4 rounded-xl border border-zinc-200 bg-white p-5 transition hover:border-violet-400 hover:shadow-sm dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-violet-600"
              >
                <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-violet-100 text-lg font-bold text-violet-700 dark:bg-violet-950 dark:text-violet-300">
                  {store.name.trim().charAt(0).toUpperCase() || <Store className="size-5" aria-hidden />}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold">{store.name}</p>
                  <p className="text-sm text-zinc-500">
                    {store.productCount} {store.productCount === 1 ? 'producto' : 'productos'}
                  </p>
                  {!store.acceptsPayments && (
                    <p className="mt-1 text-xs text-amber-600">Aún no acepta pagos</p>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
