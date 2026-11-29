import type { Metadata } from 'next';
import Link from 'next/link';

import { LanguageSwitcher, T } from '@/lib/i18n/client';

import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Ingresar · VERTICE' };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[linear-gradient(180deg,#ffad57_0%,#fff4e8_34%,#fffdfb_100%)] px-4 py-10">
      <div className="w-full max-w-sm rounded-[1.8rem] border border-white/80 bg-white p-8 shadow-2xl shadow-[#24105b]/10">
        <div className="flex items-center justify-between gap-3">
          <Link href="/" className="text-3xl font-black tracking-tight text-[#f36f0b]">
            VERTICE
          </Link>
          <LanguageSwitcher tone="light" />
        </div>
        <h1 className="mt-2 mb-6 text-2xl font-semibold"><T k="auth.title" /></h1>
        <LoginForm />
      </div>
    </main>
  );
}
