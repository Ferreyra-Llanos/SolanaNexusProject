import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';

import { getOwnerStore, requireUser } from '@/lib/auth';

import { OnboardingForm } from './onboarding-form';

export const metadata: Metadata = { title: 'Crea tu tienda · EMPRENDECHAIN' };

export default function OnboardingPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-zinc-50 px-4 dark:bg-zinc-950">
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
        <p className="text-sm font-bold tracking-wide text-violet-600">EMPRENDECHAIN</p>
        <h1 className="mt-2 mb-6 text-2xl font-semibold">Crea tu tienda</h1>
        <Suspense fallback={<div className="h-72 animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800" />}>
          <OnboardingGate />
        </Suspense>
      </div>
    </main>
  );
}

/** Lee la sesión (dentro del Suspense): sin usuario -> /login; con tienda -> /productos. */
async function OnboardingGate() {
  const { supabase, user } = await requireUser();
  if (await getOwnerStore(supabase, user.id)) redirect('/productos');
  return <OnboardingForm />;
}
