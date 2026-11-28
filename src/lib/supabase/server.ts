import 'server-only';

import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { connection } from 'next/server';

import type { Database } from '@/types/database';

import { getSupabasePublicEnv } from './env';

/**
 * Cliente de Supabase con la sesión del usuario, para Server Components,
 * Server Actions y Route Handlers. Respeta RLS (actúa como el usuario logueado).
 * En Next.js 16 `cookies()` es asíncrono.
 */
export async function createClient() {
  // supabase-js usa Date.now() al validar la sesión; con cacheComponents hay que
  // marcar explícitamente el render como dinámico antes de usarlo.
  await connection();
  const cookieStore = await cookies();
  const { url, anonKey } = getSupabasePublicEnv();

  return createServerClient<Database>(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Llamado desde un Server Component: no se pueden escribir cookies ahí.
          // Es seguro ignorarlo porque src/proxy.ts refresca la sesión en cada request.
        }
      },
    },
  });
}

/** Usuario autenticado (validado contra Supabase Auth) o null. */
export async function getCurrentUser() {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}
