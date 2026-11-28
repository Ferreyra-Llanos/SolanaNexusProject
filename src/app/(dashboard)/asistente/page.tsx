import type { Metadata } from 'next';
import { Suspense } from 'react';

import { requireStore } from '@/lib/auth';

import { AssistantChat } from './assistant-chat';

export const metadata: Metadata = { title: 'Asistente IA · EMPRENDECHAIN' };

export default function AsistentePage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Asistente de ventas</h1>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Pregunta por tus ingresos, productos más vendidos o stock. Las cifras salen de tus datos reales.
        </p>
      </div>
      <Suspense fallback={<div className="h-[60vh] animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />}>
        <AssistantGate />
      </Suspense>
    </div>
  );
}

async function AssistantGate() {
  await requireStore(); // redirige a /login u /onboarding si corresponde
  return <AssistantChat />;
}
