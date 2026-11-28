'use client';

import Image from 'next/image';
import { ImagePlus, LoaderCircle } from 'lucide-react';
import { useActionState, useRef, useState, type FormEvent } from 'react';

import { STORE_IMAGE_ACCEPT, uploadStoreImage } from '@/lib/store-media-client';
import { initialActionState } from '@/types/forms';

import { updateStoreCover } from './actions';

export function StoreCoverForm({ currentCover, storeId }: { currentCover: string | null; storeId: string }) {
  const [state, action, pending] = useActionState(updateStoreCover, initialActionState);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const coverUrlInput = useRef<HTMLInputElement>(null);
  const removeImageInput = useRef<HTMLInputElement>(null);
  const continueSubmit = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (continueSubmit.current) {
      continueSubmit.current = false;
      return;
    }
    const file = fileInput.current?.files?.[0];
    if (!file) return;

    event.preventDefault();
    const form = event.currentTarget;
    setUploadError(null);
    setUploading(true);
    const result = await uploadStoreImage(storeId, 'cover', file);
    if ('error' in result) {
      setUploadError(result.error);
      setUploading(false);
      return;
    }

    if (coverUrlInput.current) coverUrlInput.current.value = result.url;
    if (removeImageInput.current) removeImageInput.current.checked = false;
    if (fileInput.current) fileInput.current.value = '';
    continueSubmit.current = true;
    form.requestSubmit();
    setUploading(false);
  }

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="flex items-center gap-2 font-semibold">
        <ImagePlus className="size-5 text-violet-600" aria-hidden /> Portada de la tienda
      </h2>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        Esta imagen aparece en la parte superior de tu tarjeta en el directorio.
      </p>
      {currentCover && (
        <div className="relative mt-4 aspect-[3/1] max-w-xl overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-800">
          <Image src={currentCover} alt="Portada actual de la tienda" fill unoptimized sizes="(max-width: 640px) 100vw, 576px" className="object-cover" />
        </div>
      )}
      <form action={action} onSubmit={handleSubmit} className="mt-4 flex flex-col gap-3">
        <label htmlFor="cover_image_file" className="block text-sm font-medium">Subir imagen de portada</label>
        <input
          id="cover_image_file"
          ref={fileInput}
          name="cover_image_file"
          type="file"
          accept={STORE_IMAGE_ACCEPT}
          className="block w-full max-w-xl rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-violet-100 file:px-3 file:py-1.5 file:font-medium file:text-violet-800 dark:border-zinc-700 dark:bg-zinc-800 dark:file:bg-violet-950 dark:file:text-violet-200"
        />
        <input key={currentCover ?? 'no-cover'} ref={coverUrlInput} type="hidden" name="cover_image_url" defaultValue={currentCover ?? ''} />
        <p className="text-xs text-zinc-500">JPG, PNG o WebP · máximo 5 MB.</p>
        {currentCover && (
          <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
            <input ref={removeImageInput} type="checkbox" name="remove_image" value="true" /> Quitar portada actual
          </label>
        )}
        {(uploadError || state.error) && <p role="alert" className="text-sm text-red-600">{uploadError ?? state.error}</p>}
        {state.success && <p className="text-sm text-emerald-600">{state.success}</p>}
        <button
          type="submit"
          disabled={pending || uploading}
          className="inline-flex w-fit items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
        >
          {(pending || uploading) && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {uploading ? 'Subiendo imagen…' : 'Guardar portada'}
        </button>
      </form>
      <p className="mt-2 text-xs text-zinc-500">Al quitar la portada, el directorio vuelve a mostrar la imagen predeterminada.</p>
    </section>
  );
}
