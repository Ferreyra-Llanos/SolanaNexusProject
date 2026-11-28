'use server';

import { redirect } from 'next/navigation';

import { getOwnerStore, requireUser } from '@/lib/auth';
import { firstIssue, formFields, storeSchema } from '@/lib/validation';
import type { ActionState } from '@/types/forms';

export async function createStore(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  if (await getOwnerStore(supabase, user.id)) redirect('/productos');

  const parsed = storeSchema.safeParse(formFields(formData, ['name', 'slug', 'wallet_address']));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const { error } = await supabase.from('stores').insert({ ...parsed.data, owner_id: user.id });
  if (error) {
    if (error.code === '23505') return { error: 'Esa dirección de tienda ya está en uso, elige otra.' };
    console.error('[createStore]', error);
    return { error: 'No se pudo crear la tienda' };
  }
  redirect('/productos');
}
