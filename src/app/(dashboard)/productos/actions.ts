'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { requireStore } from '@/lib/auth';
import { firstIssue, formFields, productSchema, walletSchema } from '@/lib/validation';
import type { ActionState } from '@/types/forms';

/**
 * Todas las mutaciones usan el cliente con la sesión del usuario: RLS impide
 * tocar tiendas o productos ajenos. El filtro por store_id es una segunda barrera.
 */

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

const PRODUCT_FIELDS = ['name', 'description', 'price_usdc', 'stock', 'image_url'] as const;

export async function saveProduct(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, store } = await requireStore();

  const parsed = productSchema.safeParse(formFields(formData, PRODUCT_FIELDS));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const rawId = String(formData.get('id') ?? '');
  if (rawId) {
    const id = z.uuid().safeParse(rawId);
    if (!id.success) return { error: 'Producto inválido' };
    const { data, error } = await supabase
      .from('products')
      .update(parsed.data)
      .eq('id', id.data)
      .eq('store_id', store.id)
      .select('id')
      .maybeSingle();
    if (error || !data) {
      if (error) console.error('[saveProduct:update]', error);
      return { error: 'No se pudo actualizar el producto' };
    }
    revalidatePath('/productos');
    return { success: 'Producto actualizado' };
  }

  const { error } = await supabase.from('products').insert({ ...parsed.data, store_id: store.id });
  if (error) {
    console.error('[saveProduct:insert]', error);
    return { error: 'No se pudo crear el producto' };
  }
  revalidatePath('/productos');
  return { success: 'Producto creado' };
}

export async function deleteProduct(productId: string): Promise<ActionState> {
  const { supabase, store } = await requireStore();
  const id = z.uuid().safeParse(productId);
  if (!id.success) return { error: 'Producto inválido' };

  // Las órdenes guardan un snapshot del producto en `items`, así que borrarlo
  // no altera el historial de ventas ni sus hashes.
  const { error } = await supabase.from('products').delete().eq('id', id.data).eq('store_id', store.id);
  if (error) {
    console.error('[deleteProduct]', error);
    return { error: 'No se pudo eliminar el producto' };
  }
  revalidatePath('/productos');
  return { success: 'Producto eliminado' };
}
