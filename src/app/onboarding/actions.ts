'use server';

import { redirect } from 'next/navigation';

import { getOwnerStore, requireUser } from '@/lib/auth';
import { getServerT } from '@/lib/i18n/server';
import { firstIssue, formFields, storeSchema } from '@/lib/validation';
import type { ActionState } from '@/types/forms';

export async function createStore(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const { supabase, user } = await requireUser();
  if (await getOwnerStore(supabase, user.id)) redirect('/productos');

  const { locale, t } = await getServerT();
  const parsed = storeSchema.safeParse(formFields(formData, ['name', 'slug', 'wallet_address']));
  if (!parsed.success) {
    // El esquema es compartido con el panel (en español); en inglés se usa un mensaje por campo.
    if (locale === 'es') return { error: firstIssue(parsed.error) };
    const field = parsed.error.issues[0]?.path[0];
    return { error: t(field === 'name' ? 'onb.err.name' : field === 'slug' ? 'onb.err.slug' : 'onb.err.wallet') };
  }

  const { error } = await supabase.from('stores').insert({ ...parsed.data, owner_id: user.id });
  if (error) {
    if (error.code === '23505') return { error: t('onb.err.slugTaken') };
    console.error('[createStore]', error);
    return { error: t('onb.err.create') };
  }
  redirect('/productos');
}
