'use client';

import { LoaderCircle, Wallet } from 'lucide-react';
import { useActionState } from 'react';

import { useT } from '@/lib/i18n/client';
import { initialActionState } from '@/types/forms';

import { updateWallet } from './actions';

export function WalletForm({ currentWallet }: { currentWallet: string | null }) {
  const t = useT();
  const [state, action, pending] = useActionState(updateWallet, initialActionState);

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="flex items-center gap-2 font-semibold">
        <Wallet className="size-5 text-violet-600" aria-hidden /> {t('walletForm.title')}
      </h2>
      {!currentWallet && (
        <p className="mt-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {t('walletForm.missing')}
        </p>
      )}
      <form action={action} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="wallet_address" className="sr-only">
          {t('walletForm.label')}
        </label>
        <input
          id="wallet_address"
          name="wallet_address"
          required
          defaultValue={currentWallet ?? ''}
          placeholder={t('walletForm.placeholder')}
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-800"
        />
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
        >
          {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {t('walletForm.save')}
        </button>
      </form>
      {state.error && (
        <p role="alert" className="mt-2 text-sm text-red-600">
          {state.error}
        </p>
      )}
      {state.success && <p className="mt-2 text-sm text-emerald-600">{state.success}</p>}
    </section>
  );
}
