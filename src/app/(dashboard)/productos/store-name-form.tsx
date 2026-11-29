'use client';

import { LoaderCircle, PenLine } from 'lucide-react';
import { useActionState, useState } from 'react';

import { useT } from '@/lib/i18n/client';
import { initialActionState } from '@/types/forms';

import { updateStoreName } from './actions';

const MAX_NAME_LENGTH = 120;

export function StoreNameForm({ currentName, slug }: { currentName: string; slug: string }) {
  const t = useT();
  const [state, action, pending] = useActionState(updateStoreName, initialActionState);
  const [name, setName] = useState(currentName);
  const unchanged = name.trim() === currentName;

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-5">
      <h2 className="flex items-center gap-2 font-semibold">
        <PenLine className="size-5 text-violet-600" aria-hidden /> {t('storeName.title')}
      </h2>
      <p className="mt-1 text-sm text-zinc-600">{t('storeName.text', { url: `/tienda/${slug}` })}</p>
      <form action={action} className="mt-4 flex flex-col gap-2 sm:flex-row">
        <label htmlFor="store-name" className="sr-only">
          {t('storeName.title')}
        </label>
        <input
          id="store-name"
          name="name"
          required
          maxLength={MAX_NAME_LENGTH}
          value={name}
          onChange={(event) => setName(event.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-[#211541]"
        />
        <button
          type="submit"
          disabled={pending || unchanged || !name.trim()}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#24105b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#392078] disabled:opacity-50"
        >
          {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {t('storeName.save')}
        </button>
      </form>
      {state.error && <p role="alert" className="mt-2 text-sm text-red-600">{state.error}</p>}
      {state.success && <p className="mt-2 text-sm text-emerald-600">{state.success}</p>}
    </section>
  );
}
