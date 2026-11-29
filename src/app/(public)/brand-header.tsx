import { ReceiptText, Store } from 'lucide-react';
import Link from 'next/link';

import { LanguageSwitcher, T } from '@/lib/i18n/client';

export function BrandHeader() {
  return (
    <header className="bg-[#24105b] text-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-x-8 gap-y-3 px-5 py-4 lg:px-8">
        <Link href="/tiendas" className="text-3xl font-black tracking-tight text-[#ff9a2f] sm:text-4xl">
          VERTICE
        </Link>
        <nav aria-label="Navegación principal" className="flex items-center gap-3 text-sm font-medium sm:gap-6">
          <Link href="/tiendas" className="inline-flex items-center gap-2 rounded-full px-3 py-2 hover:bg-white/10">
            <Store className="size-4" aria-hidden /> <span><T k="nav.explore" /></span>
          </Link>
          <Link href="/mis-pedidos" className="inline-flex items-center gap-2 rounded-full px-3 py-2 hover:bg-white/10">
            <ReceiptText className="size-4" aria-hidden /> <span><T k="nav.myOrders" /></span>
          </Link>
          <LanguageSwitcher />
        </nav>
      </div>
    </header>
  );
}
