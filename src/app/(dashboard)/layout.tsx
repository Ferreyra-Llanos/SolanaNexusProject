import { ExternalLink, LogOut } from 'lucide-react';
import Link from 'next/link';
import { Suspense } from 'react';

import { signOut } from '@/app/(auth)/login/actions';
import { requireStore } from '@/lib/auth';

import { DashboardNav } from './dashboard-nav';

/**
 * Layout del panel. No hace await a nivel superior (cacheComponents): la
 * navegación es estática y solo el menú del usuario lee la sesión, dentro de
 * su propio <Suspense>. Cada página valida la sesión por su cuenta.
 */
export default function DashboardLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-4">
            <Link href="/productos" className="text-sm font-bold tracking-wide text-violet-600">
              EMPRENDECHAIN
            </Link>
            <DashboardNav />
          </div>
          <Suspense fallback={<div className="h-8 w-40 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />}>
            <UserMenu />
          </Suspense>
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
        className="inline-flex items-center gap-1 text-violet-600 hover:underline"
      >
        Ver mi tienda <ExternalLink className="size-3.5" aria-hidden />
      </Link>
      <span className="hidden max-w-48 truncate text-zinc-500 sm:inline" title={user.email}>
        {user.email}
      </span>
      <form action={signOut}>
        <button
          type="submit"
          aria-label="Cerrar sesión"
          className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <LogOut className="size-4" />
        </button>
      </form>
    </div>
  );
}
