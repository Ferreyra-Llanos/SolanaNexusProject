'use client';

import { LoaderCircle, Store } from 'lucide-react';
import { useActionState, useState } from 'react';

import { initialActionState } from '@/types/forms';

import { updateStoreDescription } from './actions';

const MAX_DESCRIPTION_LENGTH = 180;

export function StoreDescriptionForm({ currentDescription }: { currentDescription: string | null }) {
  const [state, action, pending] = useActionState(updateStoreDescription, initialActionState);
  const [description, setDescription] = useState(currentDescription ?? '');

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="flex items-center gap-2 font-semibold">
        <Store className="size-5 text-violet-600" aria-hidden /> Descripción del negocio
      </h2>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        Aparece debajo del nombre de tu tienda en las tarjetas del directorio.
      </p>
      <form action={action} className="mt-4 space-y-3">
        <label htmlFor="store-description" className="sr-only">Descripción del negocio</label>
        <textarea
          id="store-description"
          name="description"
          rows={3}
          maxLength={MAX_DESCRIPTION_LENGTH}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Cuéntales qué ofreces o qué hace especial a tu negocio."
          aria-describedby="store-description-count"
          className="w-full resize-y rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-[#211541] placeholder:text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-white dark:placeholder:text-zinc-300"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span id="store-description-count" className="text-xs text-zinc-500">
            {description.length}/{MAX_DESCRIPTION_LENGTH} caracteres
          </span>
          <button
            type="submit"
            disabled={pending}
            className="inline-flex items-center gap-2 rounded-full bg-[#24105b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#392078] disabled:opacity-50"
          >
            {pending && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            Guardar descripción
          </button>
        </div>
      </form>
      {state.error && <p role="alert" className="mt-2 text-sm text-red-600">{state.error}</p>}
      {state.success && <p className="mt-2 text-sm text-emerald-600">{state.success}</p>}
    </section>
  );
}
