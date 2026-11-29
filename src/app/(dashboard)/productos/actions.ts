'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { requireStore } from '@/lib/auth';
import type { MessageKey } from '@/lib/i18n/messages';
import { getServerT } from '@/lib/i18n/server';
import { STORE_MEDIA_BUCKET } from '@/lib/store-media';
import { firstIssue, formFields, productSchema, storeCoverSchema, storeDescriptionSchema, storeSchema, walletSchema } from '@/lib/validation';
import type { ActionState } from '@/types/forms';

/**
 * Todas las mutaciones usan el cliente con la sesión del usuario: RLS impide
 * tocar tiendas o productos ajenos. El filtro por store_id es una segunda barrera.
 */

/**
 * Error de validación para mostrar. Los esquemas son compartidos y sus mensajes
 * están en español; en inglés se usa un mensaje por campo.
 */
async function issueMessage(error: z.ZodError, fieldKeys: Partial<Record<string, MessageKey>>, fallback: MessageKey) {
  const { locale, t } = await getServerT();
  if (locale === 'es') return firstIssue(error);
  const field = error.issues[0]?.path[0];
  return t((typeof field === 'string' && fieldKeys[field]) || fallback);
}

const PRODUCT_FIELD_ERRORS: Partial<Record<string, MessageKey>> = {
  name: 'prod.err.name',
  description: 'prod.err.description',
  price_usdc: 'prod.err.price',
  stock: 'prod.err.stock',
  image_url: 'prod.err.image',
};

function ownedStoreMediaPath(url: string | null, storeId: string): string | null {
  if (!url) return null;
  try {
    const pathname = new URL(url).pathname;
    const marker = `/storage/v1/object/public/${STORE_MEDIA_BUCKET}/`;
    const markerIndex = pathname.indexOf(marker);
    if (markerIndex < 0) return null;
    const path = decodeURIComponent(pathname.slice(markerIndex + marker.length));
    return path.startsWith(`${storeId}/`) && !path.split('/').includes('..') ? path : null;
  } catch {
    return null;
  }
}

async function removeStoreMedia(supabase: Awaited<ReturnType<typeof requireStore>>['supabase'], url: string | null, storeId: string) {
  const path = ownedStoreMediaPath(url, storeId);
  if (!path) return;
  const { error } = await supabase.storage.from(STORE_MEDIA_BUCKET).remove([path]);
  if (error) console.error('[store-media:remove]', error.message);
}

export async function updateWallet(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, store } = await requireStore();
  const { t } = await getServerT();
  const parsed = walletSchema.safeParse(String(formData.get('wallet_address') ?? ''));
  if (!parsed.success) return { error: await issueMessage(parsed.error, {}, 'onb.err.wallet') };

  const { error } = await supabase.from('stores').update({ wallet_address: parsed.data }).eq('id', store.id);
  if (error) {
    console.error('[updateWallet]', error);
    return { error: t('prod.err.walletSave') };
  }
  revalidatePath('/productos');
  return { success: t('prod.ok.wallet') };
}

export async function updateStoreCover(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, store } = await requireStore();
  const { t } = await getServerT();
  const removeCurrent = formData.get('remove_image') === 'true';
  const parsed = storeCoverSchema.safeParse(removeCurrent ? '' : String(formData.get('cover_image_url') ?? '').trim());
  if (!parsed.success) return { error: await issueMessage(parsed.error, {}, 'prod.err.cover') };

  const previousCover = store.cover_image_url;
  const { error } = await supabase.from('stores').update({ cover_image_url: parsed.data }).eq('id', store.id);
  if (error) {
    console.error('[updateStoreCover]', error);
    if (parsed.data !== previousCover) await removeStoreMedia(supabase, parsed.data, store.id);
    return { error: t('prod.err.coverSave') };
  }
  if (parsed.data !== previousCover) await removeStoreMedia(supabase, previousCover, store.id);
  revalidatePath('/productos');
  revalidatePath('/tiendas');
  revalidatePath(`/tienda/${store.slug}`);
  return { success: parsed.data ? t('prod.ok.cover') : t('prod.ok.coverRemoved') };
}

/**
 * Cambia el nombre visible de la tienda. El slug (la URL) no cambia, así que los
 * enlaces compartidos siguen funcionando. El hash de las órdenes no incluye el
 * nombre: los comprobantes y su verificación on-chain no se ven afectados.
 */
export async function updateStoreName(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, store } = await requireStore();
  const { t } = await getServerT();
  const parsed = storeSchema.shape.name.safeParse(String(formData.get('name') ?? ''));
  if (!parsed.success) return { error: await issueMessage(parsed.error, {}, 'onb.err.name') };
  if (parsed.data === store.name) return { success: t('storeName.ok') };

  const { error } = await supabase.from('stores').update({ name: parsed.data }).eq('id', store.id);
  if (error) {
    console.error('[updateStoreName]', error);
    return { error: t('storeName.err') };
  }
  revalidatePath('/productos');
  revalidatePath('/tiendas');
  revalidatePath(`/tienda/${store.slug}`);
  return { success: t('storeName.ok') };
}

export async function updateStoreDescription(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, store } = await requireStore();
  const { t } = await getServerT();
  const parsed = storeDescriptionSchema.safeParse(String(formData.get('description') ?? ''));
  if (!parsed.success) return { error: await issueMessage(parsed.error, {}, 'prod.err.storeDescription') };

  const { error } = await supabase.from('stores').update({ description: parsed.data }).eq('id', store.id);
  if (error) {
    console.error('[updateStoreDescription]', error);
    return { error: t('prod.err.descriptionSave') };
  }
  revalidatePath('/productos');
  revalidatePath('/tiendas');
  revalidatePath(`/tienda/${store.slug}`);
  return { success: t('prod.ok.description') };
}

const PRODUCT_FIELDS = ['name', 'description', 'price_usdc', 'stock', 'image_url'] as const;

export async function saveProduct(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, store } = await requireStore();
  const { t } = await getServerT();

  const values = formFields(formData, PRODUCT_FIELDS);
  if (formData.get('remove_image') === 'true') values.image_url = '';
  const parsed = productSchema.safeParse(values);
  if (!parsed.success) return { error: await issueMessage(parsed.error, PRODUCT_FIELD_ERRORS, 'prod.err.invalid') };

  const rawId = String(formData.get('id') ?? '');
  if (rawId) {
    const id = z.uuid().safeParse(rawId);
    if (!id.success) return { error: t('prod.err.invalidProduct') };
    const { data: previous, error: previousError } = await supabase
      .from('products')
      .select('image_url')
      .eq('id', id.data)
      .eq('store_id', store.id)
      .maybeSingle();
    if (previousError || !previous) return { error: t('prod.err.notFound') };

    const { data, error } = await supabase
      .from('products')
      .update(parsed.data)
      .eq('id', id.data)
      .eq('store_id', store.id)
      .select('id')
      .maybeSingle();
    if (error || !data) {
      if (error) console.error('[saveProduct:update]', error);
      if (parsed.data.image_url !== previous.image_url) await removeStoreMedia(supabase, parsed.data.image_url, store.id);
      return { error: t('prod.err.update') };
    }
    if (parsed.data.image_url !== previous.image_url) await removeStoreMedia(supabase, previous.image_url, store.id);
    revalidatePath('/productos');
    revalidatePath('/tiendas');
    revalidatePath(`/tienda/${store.slug}`);
    return { success: t('prod.ok.updated') };
  }

  const { error } = await supabase.from('products').insert({ ...parsed.data, store_id: store.id });
  if (error) {
    console.error('[saveProduct:insert]', error);
    await removeStoreMedia(supabase, parsed.data.image_url, store.id);
    return { error: t('prod.err.create') };
  }
  revalidatePath('/productos');
  revalidatePath('/tiendas');
  revalidatePath(`/tienda/${store.slug}`);
  return { success: t('prod.ok.created') };
}

export async function deleteProduct(productId: string): Promise<ActionState> {
  const { supabase, store } = await requireStore();
  const { t } = await getServerT();
  const id = z.uuid().safeParse(productId);
  if (!id.success) return { error: t('prod.err.invalidProduct') };

  // Las órdenes guardan un snapshot del producto en `items`, así que borrarlo
  // no altera el historial de ventas ni sus hashes.
  const { data, error } = await supabase
    .from('products')
    .delete()
    .eq('id', id.data)
    .eq('store_id', store.id)
    .select('image_url')
    .maybeSingle();
  if (error || !data) {
    console.error('[deleteProduct]', error);
    return { error: t('prod.err.delete') };
  }
  await removeStoreMedia(supabase, data.image_url, store.id);
  revalidatePath('/productos');
  revalidatePath('/tiendas');
  revalidatePath(`/tienda/${store.slug}`);
  return { success: t('prod.ok.deleted') };
}
