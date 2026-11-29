import 'server-only';

import { cookies } from 'next/headers';

import { DEFAULT_LOCALE, LOCALE_COOKIE, type Locale, type MessageKey, translate } from './messages';

/**
 * Idioma elegido por el visitante, para Server Actions y Route Handlers.
 * No usar en componentes de página: leer cookies ahí vuelve dinámica la página
 * (ver src/lib/i18n/client.tsx).
 */
export async function getRequestLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return value === 'en' || value === 'es' ? value : DEFAULT_LOCALE;
}

export async function getServerT() {
  const locale = await getRequestLocale();
  return {
    locale,
    t: (key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars),
  };
}
