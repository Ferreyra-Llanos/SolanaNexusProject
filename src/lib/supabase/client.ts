import { createBrowserClient } from '@supabase/ssr';

import type { Database } from '@/types/database';

import { getSupabasePublicEnv } from './env';

/**
 * Cliente de Supabase para Client Components ('use client').
 * Usa la anon key: todo acceso pasa por RLS. createBrowserClient ya es singleton.
 */
export function createClient() {
  const { url, anonKey } = getSupabasePublicEnv();
  return createBrowserClient<Database>(url, anonKey);
}
