'use client';

import { ImageOff, LoaderCircle, Pencil, Plus, Trash, X } from 'lucide-react';
import { useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from 'react';

import { useT } from '@/lib/i18n/client';
import { formatUsdc } from '@/lib/solana';
import { STORE_IMAGE_ACCEPT, uploadStoreImage } from '@/lib/store-media-client';
import type { Product } from '@/types/database';
import { initialActionState } from '@/types/forms';

import { deleteProduct, saveProduct } from './actions';

const LOW_STOCK = 5;

export function ProductManager({ products, currency, storeId }: { products: Product[]; currency: string; storeId: string }) {
  // null = formulario cerrado, 'new' = crear, Product = editar
  const t = useT();
  const [editing, setEditing] = useState<Product | 'new' | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function handleDelete(product: Product) {
    if (!window.confirm(t('prod.confirmDelete', { name: product.name }))) return;
    setDeletingId(product.id);
    setDeleteError(null);
    startTransition(async () => {
      const result = await deleteProduct(product.id);
      if (result.error) setDeleteError(result.error);
      setDeletingId(null);
    });
  }

  return (
    <section className="rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between border-b border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="font-semibold">{t('dash.nav.products')} ({products.length})</h2>
        {editing === null && (
          <button
            type="button"
            onClick={() => setEditing('new')}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900"
          >
            <Plus className="size-4" aria-hidden /> {t('prod.new')}
          </button>
        )}
      </div>

      {editing !== null && (
        <ProductForm
          key={editing === 'new' ? 'new' : editing.id}
          product={editing === 'new' ? null : editing}
          currency={currency}
          storeId={storeId}
          onDone={() => setEditing(null)}
        />
      )}

      {deleteError && (
        <p role="alert" className="px-5 pt-4 text-sm text-red-600">
          {deleteError}
        </p>
      )}

      {products.length === 0 ? (
        <p className="p-8 text-center text-zinc-500">{t('prod.empty')}</p>
      ) : (
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {products.map((product) => (
            <li key={product.id} className="flex items-center gap-4 p-4">
              <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-zinc-100 dark:bg-zinc-800">
                {product.image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- URLs externas arbitrarias
                  <img src={product.image_url} alt="" className="size-full object-cover" />
                ) : (
                  <ImageOff className="size-5 text-zinc-400" aria-hidden />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{product.name}</p>
                <p className="text-sm text-zinc-500">
                  {formatUsdc(product.price_usdc)} {currency} ·{' '}
                  <span className={product.stock <= LOW_STOCK ? 'font-medium text-amber-600' : undefined}>
                    {t('prod.stockShort', { count: product.stock })}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(product)}
                aria-label={t('prod.editAria', { name: product.name })}
                className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <Pencil className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => handleDelete(product)}
                disabled={deletingId === product.id}
                aria-label={t('prod.deleteAria', { name: product.name })}
                className="rounded-lg p-2 text-zinc-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950"
              >
                {deletingId === product.id ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <Trash className="size-4" />
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const inputClass =
  'mt-1 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-800';

function ProductForm({
  product,
  currency,
  storeId,
  onDone,
}: {
  product: Product | null;
  currency: string;
  storeId: string;
  onDone: () => void;
}) {
  const t = useT();
  const [state, action, pending] = useActionState(saveProduct, initialActionState);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const imageUrlInput = useRef<HTMLInputElement>(null);
  const removeImageInput = useRef<HTMLInputElement>(null);
  const continueSubmit = useRef(false);

  // Cerrar el formulario cuando se guardó bien.
  useEffect(() => {
    if (state.success) onDone();
  }, [state, onDone]);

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
    const result = await uploadStoreImage(storeId, 'products', file);
    if ('error' in result) {
      setUploadError(t(result.error));
      setUploading(false);
      return;
    }

    if (imageUrlInput.current) imageUrlInput.current.value = result.url;
    if (removeImageInput.current) removeImageInput.current.checked = false;
    if (fileInput.current) fileInput.current.value = '';
    continueSubmit.current = true;
    form.requestSubmit();
    setUploading(false);
  }

  return (
    <form action={action} onSubmit={handleSubmit} className="grid gap-4 border-b border-zinc-200 bg-zinc-50 p-5 sm:grid-cols-2 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex items-center justify-between sm:col-span-2">
        <h3 className="font-medium">{product ? t('prod.editTitle', { name: product.name }) : t('prod.new')}</h3>
        <button type="button" onClick={onDone} aria-label={t('prod.cancel')} className="rounded p-1 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800">
          <X className="size-4" />
        </button>
      </div>
      {product && <input type="hidden" name="id" value={product.id} />}

      <div className="sm:col-span-2">
        <label htmlFor="p-name" className="block text-sm font-medium">
          {t('prod.name')}
        </label>
        <input id="p-name" name="name" required maxLength={160} defaultValue={product?.name} className={inputClass} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="p-description" className="block text-sm font-medium">
          {t('prod.description')}
        </label>
        <textarea
          id="p-description"
          name="description"
          rows={2}
          maxLength={2000}
          defaultValue={product?.description ?? ''}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="p-price" className="block text-sm font-medium">
          {t('prod.price', { currency })}
        </label>
        <input
          id="p-price"
          name="price_usdc"
          required
          inputMode="decimal"
          placeholder="12.50"
          defaultValue={product ? formatUsdc(product.price_usdc) : ''}
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="p-stock" className="block text-sm font-medium">
          Stock
        </label>
        <input
          id="p-stock"
          name="stock"
          type="number"
          required
          min={0}
          step={1}
          defaultValue={product?.stock ?? 0}
          className={inputClass}
        />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="p-image" className="block text-sm font-medium">{t('prod.image')} <span className="font-normal text-zinc-500">{t('prod.optional')}</span></label>
        {product?.image_url && (
          <div className="mt-2 flex items-center gap-3">
            <div className="size-16 overflow-hidden rounded-lg bg-zinc-200 dark:bg-zinc-800">
              {/* eslint-disable-next-line @next/next/no-img-element -- URLs antiguas y Storage público de Supabase */}
              <img src={product.image_url} alt={t('prod.currentImageAlt', { name: product.name })} className="size-full object-cover" />
            </div>
            <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
              <input ref={removeImageInput} type="checkbox" name="remove_image" value="true" /> {t('prod.removeImage')}
            </label>
          </div>
        )}
        <input
          id="p-image"
          ref={fileInput}
          name="image_file"
          type="file"
          accept={STORE_IMAGE_ACCEPT}
          className={inputClass}
        />
        <input ref={imageUrlInput} type="hidden" name="image_url" defaultValue={product?.image_url ?? ''} />
        <p className="mt-1 text-xs text-zinc-500">{t('prod.imageHint')}</p>
      </div>

      {(uploadError || state.error) && (
        <p role="alert" className="text-sm text-red-600 sm:col-span-2">
          {uploadError ?? state.error}
        </p>
      )}

      <div className="flex gap-2 sm:col-span-2">
        <button
          type="submit"
          disabled={pending || uploading}
          className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
        >
          {(pending || uploading) && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          {uploading ? t('prod.uploading') : product ? t('prod.saveChanges') : t('prod.create')}
        </button>
        <button type="button" onClick={onDone} className="rounded-lg px-4 py-2 text-sm hover:bg-zinc-200 dark:hover:bg-zinc-800">
          {t('prod.cancel')}
        </button>
      </div>
    </form>
  );
}
