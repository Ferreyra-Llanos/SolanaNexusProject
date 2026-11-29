'use client';

import { LoaderCircle } from 'lucide-react';
import { useActionState, useState } from 'react';

import { useT } from '@/lib/i18n/client';
import { initialActionState } from '@/types/forms';

import { createStore } from './actions';

function slugify(value: string) {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

const inputClass =
  'mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-800';

export function OnboardingForm() {
  const t = useT();
  const [state, action, pending] = useActionState(createStore, initialActionState);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);

  return (
    <form action={action} className="space-y-4">
      <div>
        <label htmlFor="name" className="block text-sm font-medium">
          {t('onb.name')}
        </label>
        <input
          id="name"
          name="name"
          required
          maxLength={120}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            if (!slugEdited) setSlug(slugify(e.target.value));
          }}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="slug" className="block text-sm font-medium">
          {t('onb.slug')}
        </label>
        <div className="mt-1 flex items-center rounded-lg border border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-800">
          <span className="pl-3 text-sm text-zinc-500">/tienda/</span>
          <input
            id="slug"
            name="slug"
            required
            minLength={3}
            maxLength={60}
            pattern="[a-z0-9]+(-[a-z0-9]+)*"
            value={slug}
            onChange={(e) => {
              setSlugEdited(true);
              setSlug(e.target.value.toLowerCase());
            }}
            className="w-full rounded-r-lg bg-transparent px-1 py-2 outline-none"
          />
        </div>
      </div>
      <div>
        <label htmlFor="wallet_address" className="block text-sm font-medium">
          {t('onb.wallet')} <span className="font-normal text-zinc-500">{t('onb.walletOptional')}</span>
        </label>
        <input id="wallet_address" name="wallet_address" placeholder={t('onb.walletPlaceholder')} className={`${inputClass} font-mono text-sm`} />
      </div>

      {state.error && (
        <p role="alert" className="text-sm text-red-600">
          {state.error}
        </p>
      )}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 font-medium text-white hover:bg-violet-700 disabled:opacity-50"
      >
        {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        {t('home.createStore')}
      </button>
    </form>
  );
}
