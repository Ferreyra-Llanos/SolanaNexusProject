import { ExternalLink, LogOut } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';

import { signOut } from '@/app/(auth)/login/actions';
import { requireStore } from '@/lib/auth';
import { LanguageSwitcher, T } from '@/lib/i18n/client';

import { DashboardNav } from './dashboard-nav';

/**
 * Layout del panel. No hace await a nivel superior (cacheComponents): la
 * navegación es estática y solo el menú del usuario lee la sesión, dentro de
 * su propio <Suspense>. Cada página valida la sesión por su cuenta.
 */
export default function DashboardLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="border-b border-white/10 bg-[#24105b] text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-4">
            <Link href="/" className="text-2xl font-black tracking-tight text-[#ff9a2f]">
              VERTICE
            </Link>
            <DashboardNav />
          </div>
          <div className="flex items-center gap-3">
            <LanguageSwitcher />
            <Suspense fallback={<div className="h-8 w-40 animate-pulse rounded-full bg-white/10" />}>
              <UserMenu />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}

async function UserMenu() {
  const { user, store } = await requireStore();
  return (
    <div className="flex items-center gap-3 text-sm">
      <Link
        href={`/tienda/${store.slug}`}
        target="_blank"
        className="inline-flex items-center gap-1 text-white/90 hover:text-[#ffb45e] hover:underline"
      >
        <T k="dash.viewStore" /> <ExternalLink className="size-3.5" aria-hidden />
      </Link>
      <span className="hidden max-w-48 truncate text-white/60 sm:inline" title={user.email}>
        {user.email}
      </span>
      <form action={signOut}>
        <button
          type="submit"
          className="rounded-lg p-2 text-white/80 hover:bg-white/10 hover:text-white"
        >
          <LogOut className="size-4" aria-hidden />
          <span className="sr-only"><T k="dash.signOut" /></span>
        </button>
      </form>
    </div>
  );
}
