import type { Metadata } from 'next';
import Link from 'next/link';

import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Ingresar · EMPRENDECHAIN' };

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 dark:bg-zinc-950">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <Link href="/" className="text-sm font-bold tracking-wide text-violet-600">
          EMPRENDECHAIN
        </Link>
        <h1 className="mt-2 mb-6 text-2xl font-semibold">Panel del emprendedor</h1>
        <LoginForm />
      </div>
    </main>
  );
}
