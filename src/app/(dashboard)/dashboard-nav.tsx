'use client';

import { Bot, Package, Receipt } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { useT } from '@/lib/i18n/client';
import type { MessageKey } from '@/lib/i18n/messages';

const LINKS: { href: string; label: MessageKey; icon: typeof Package }[] = [
  { href: '/productos', label: 'dash.nav.products', icon: Package },
  { href: '/ventas', label: 'dash.nav.sales', icon: Receipt },
  { href: '/asistente', label: 'dash.nav.nex', icon: Bot },
];

export function DashboardNav() {
  const pathname = usePathname();
  const t = useT();
  return (
    <nav className="flex gap-1 overflow-x-auto" aria-label={t('dash.navLabel')}>
      {LINKS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
              active
                ? 'bg-[#ff9a2f] text-[#24105b]'
                : 'text-white/75 hover:bg-white/10 hover:text-white'
            }`}
          >
            <Icon className="size-4" aria-hidden />
            {t(label)}
          </Link>
        );
      })}
    </nav>
  );
}
