import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';

import { getOwnerStore, requireUser } from '@/lib/auth';

import { LanguageSwitcher, T } from '@/lib/i18n/client';

import { OnboardingForm } from './onboarding-form';

export const metadata: Metadata = { title: 'Crea tu tienda · VERTICE' };

export default function OnboardingPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[linear-gradient(180deg,#ffad57_0%,#fff4e8_34%,#fffdfb_100%)] px-4 py-10">
      <div className="w-full max-w-md rounded-[1.8rem] border border-white/80 bg-white p-8 shadow-2xl shadow-[#24105b]/10">
        <div className="flex items-center justify-between gap-3">
          <p className="text-3xl font-black tracking-tight text-[#f36f0b]">VERTICE</p>
          <LanguageSwitcher tone="light" />
        </div>
        <h1 className="mt-2 mb-6 text-2xl font-semibold"><T k="onb.title" /></h1>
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
