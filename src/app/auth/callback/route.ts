import { NextResponse, type NextRequest } from 'next/server';

import { createClient } from '@/lib/supabase/server';

/**
 * GET /auth/callback?code=...
 * Destino del enlace de confirmación de email de Supabase (flujo PKCE).
 * Canjea el código por una sesión y manda al usuario a crear su tienda.
 */
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get('code');
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL('/onboarding', request.url));
  }
  return NextResponse.redirect(new URL('/login', request.url));
}
