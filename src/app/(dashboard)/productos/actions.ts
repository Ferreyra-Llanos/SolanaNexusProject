'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { requireStore } from '@/lib/auth';
import { STORE_MEDIA_BUCKET } from '@/lib/store-media';
import { firstIssue, formFields, productSchema, storeCoverSchema, storeDescriptionSchema, walletSchema } from '@/lib/validation';
import type { ActionState } from '@/types/forms';

/**
 * Todas las mutaciones usan el cliente con la sesión del usuario: RLS impide
 * tocar tiendas o productos ajenos. El filtro por store_id es una segunda barrera.
 */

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
  const parsed = walletSchema.safeParse(String(formData.get('wallet_address') ?? ''));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const { error } = await supabase.from('stores').update({ wallet_address: parsed.data }).eq('id', store.id);
  if (error) {
    console.error('[updateWallet]', error);
    return { error: 'No se pudo guardar la billetera' };
  }
  revalidatePath('/productos');
  return { success: 'Billetera guardada. Las órdenes ya creadas se siguen cobrando en la billetera anterior.' };
}

export async function updateStoreCover(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, store } = await requireStore();
  const removeCurrent = formData.get('remove_image') === 'true';
  const parsed = storeCoverSchema.safeParse(removeCurrent ? '' : String(formData.get('cover_image_url') ?? '').trim());
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const previousCover = store.cover_image_url;
  const { error } = await supabase.from('stores').update({ cover_image_url: parsed.data }).eq('id', store.id);
  if (error) {
    console.error('[updateStoreCover]', error);
    if (parsed.data !== previousCover) await removeStoreMedia(supabase, parsed.data, store.id);
    return { error: 'No se pudo guardar la imagen de portada' };
  }
  if (parsed.data !== previousCover) await removeStoreMedia(supabase, previousCover, store.id);
  revalidatePath('/productos');
  revalidatePath('/tiendas');
  revalidatePath(`/tienda/${store.slug}`);
  return { success: parsed.data ? 'Imagen de portada guardada' : 'Imagen de portada quitada' };
}

export async function updateStoreDescription(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, store } = await requireStore();
  const parsed = storeDescriptionSchema.safeParse(String(formData.get('description') ?? ''));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const { error } = await supabase.from('stores').update({ description: parsed.data }).eq('id', store.id);
  if (error) {
    console.error('[updateStoreDescription]', error);
    return { error: 'No se pudo guardar la descripción de la tienda' };
  }
  revalidatePath('/productos');
  revalidatePath('/tiendas');
  revalidatePath(`/tienda/${store.slug}`);
  return { success: 'Descripción de la tienda guardada' };
}

const PRODUCT_FIELDS = ['name', 'description', 'price_usdc', 'stock', 'image_url'] as const;

export async function saveProduct(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, store } = await requireStore();

  const values = formFields(formData, PRODUCT_FIELDS);
  if (formData.get('remove_image') === 'true') values.image_url = '';
  const parsed = productSchema.safeParse(values);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const rawId = String(formData.get('id') ?? '');
  if (rawId) {
    const id = z.uuid().safeParse(rawId);
    if (!id.success) return { error: 'Producto inválido' };
    const { data: previous, error: previousError } = await supabase
      .from('products')
      .select('image_url')
      .eq('id', id.data)
      .eq('store_id', store.id)
      .maybeSingle();
    if (previousError || !previous) return { error: 'No se pudo encontrar el producto' };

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
      return { error: 'No se pudo actualizar el producto' };
    }
    if (parsed.data.image_url !== previous.image_url) await removeStoreMedia(supabase, previous.image_url, store.id);
    revalidatePath('/productos');
    revalidatePath('/tiendas');
    revalidatePath(`/tienda/${store.slug}`);
    return { success: 'Producto actualizado' };
  }

  const { error } = await supabase.from('products').insert({ ...parsed.data, store_id: store.id });
  if (error) {
    console.error('[saveProduct:insert]', error);
    await removeStoreMedia(supabase, parsed.data.image_url, store.id);
    return { error: 'No se pudo crear el producto' };
  }
  revalidatePath('/productos');
  revalidatePath('/tiendas');
  revalidatePath(`/tienda/${store.slug}`);
  return { success: 'Producto creado' };
}

export async function deleteProduct(productId: string): Promise<ActionState> {
  const { supabase, store } = await requireStore();
  const id = z.uuid().safeParse(productId);
  if (!id.success) return { error: 'Producto inválido' };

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
    return { error: 'No se pudo eliminar el producto' };
  }
  await removeStoreMedia(supabase, data.image_url, store.id);
  revalidatePath('/productos');
  revalidatePath('/tiendas');
  revalidatePath(`/tienda/${store.slug}`);
  return { success: 'Producto eliminado' };
}
