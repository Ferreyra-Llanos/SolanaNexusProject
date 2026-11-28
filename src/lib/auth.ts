import 'server-only';

import type { SupabaseClient, User } from '@supabase/supabase-js';
import { redirect } from 'next/navigation';

import { createClient } from '@/lib/supabase/server';
import type { Database, Store } from '@/types/database';

export type AppSupabaseClient = SupabaseClient<Database>;

/**
 * Capa de acceso a la sesión. Todas las consultas del dashboard usan el cliente
 * con la sesión del usuario, así que RLS limita los datos a su propia tienda
 * aunque un filtro se olvide.
 *
 * Con `cacheComponents`, quien llame a estas funciones desde una página debe
 * estar dentro de un <Suspense> (leen cookies).
 */

/** Usuario + cliente, o redirige a /login. */
export async function requireUser(): Promise<{ supabase: AppSupabaseClient; user: User }> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) redirect('/login');
  return { supabase, user: data.user };
}

/** Tienda del usuario (MVP: una tienda por dueño), o null. */
export async function getOwnerStore(supabase: AppSupabaseClient, userId: string): Promise<Store | null> {
  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Usuario + su tienda, o redirige a /login o /onboarding. */
export async function requireStore(): Promise<{ supabase: AppSupabaseClient; user: User; store: Store }> {
  const { supabase, user } = await requireUser();
  const store = await getOwnerStore(supabase, user.id);
  if (!store) redirect('/onboarding');
  return { supabase, user, store };
}
