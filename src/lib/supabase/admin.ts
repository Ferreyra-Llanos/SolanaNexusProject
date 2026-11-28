import 'server-only';

import { createClient } from '@supabase/supabase-js';

import type { Database } from '@/types/database';

import { getSupabasePublicEnv } from './env';

/**
 * Cliente con la service role key: OMITE RLS.
 * Solo para el servidor, en operaciones que el comprador anónimo no puede hacer
 * con su propia sesión: crear órdenes (/api/checkout) y confirmarlas (/api/verify).
 * `server-only` hace fallar el build si se importa desde un Client Component.
 */
export function createAdminClient() {
  const { url } = getSupabasePublicEnv();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY en .env.local');
  }

  return createClient<Database>(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
