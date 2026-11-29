import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

/**
 * Proxy (antes "middleware" en Next.js <= 15).
 * Refresca la sesión de Supabase en cada request para que los Server Components
 * reciban un token válido. La autorización real vive en RLS y en cada página/ruta.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return response;

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  // No meter lógica entre createServerClient y getUser(): getUser() es lo que
  // dispara el refresco del token.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Chequeo optimista: sin sesión, las rutas del panel van directo a /login con
  // un 307 real (sin esperar al streaming). Cada página vuelve a validar.
  const { pathname } = request.nextUrl;
  if (!user && PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    const loginUrl = new URL('/login', request.url);
    const redirect = NextResponse.redirect(loginUrl);
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  return response;
}

const PROTECTED_PREFIXES = ['/productos', '/ventas', '/asistente', '/onboarding'];

export const config = {
  matcher: [
    // Todo excepto assets estáticos, imágenes y las APIs públicas de pago.
    '/((?!_next/static|_next/image|favicon.ico|api/checkout|api/verify|api/pay|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
