/**
 * Lectura de variables de entorno de Supabase.
 * Las NEXT_PUBLIC_* se referencian de forma literal para que Next.js las
 * inyecte en el bundle del navegador.
 */
export function getSupabasePublicEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error('Faltan NEXT_PUBLIC_SUPABASE_URL o NEXT_PUBLIC_SUPABASE_ANON_KEY en .env.local');
  }
  return { url, anonKey };
}
