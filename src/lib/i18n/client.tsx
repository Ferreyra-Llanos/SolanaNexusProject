'use client';

/**
 * Idioma de la parte pública (comprador). Se guarda en una cookie y se lee en el
 * navegador, así las URLs no cambian y las páginas pueden seguir prerenderizadas
 * (con `cacheComponents`, leer cookies en el servidor obligaría a renderizar todo
 * de forma dinámica). El servidor siempre renderiza en español; si el visitante
 * eligió inglés, el texto cambia al hidratar.
 */
import { Languages } from 'lucide-react';
import { useCallback, useEffect, useSyncExternalStore } from 'react';

import { formatBusinessDateTime } from '@/lib/business-time';

import { DEFAULT_LOCALE, LOCALE_COOKIE, type Locale, type MessageKey, translate } from './messages';

const LOCALE_EVENT = 'vertice:locale';

function readLocale(): Locale {
  const match = document.cookie.match(new RegExp(`(?:^|; )${LOCALE_COOKIE}=(es|en)(?:;|$)`));
  return (match?.[1] as Locale | undefined) ?? DEFAULT_LOCALE;
}

function subscribe(onChange: () => void) {
  window.addEventListener(LOCALE_EVENT, onChange);
  return () => window.removeEventListener(LOCALE_EVENT, onChange);
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribe, readLocale, () => DEFAULT_LOCALE);
}

export function setLocale(locale: Locale) {
  document.cookie = `${LOCALE_COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
  document.documentElement.lang = locale;
  window.dispatchEvent(new Event(LOCALE_EVENT));
}

export type Translate = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function useT(): Translate {
  const locale = useLocale();
  return useCallback<Translate>((key, vars) => translate(locale, key, vars), [locale]);
}

/** Texto traducido para usar dentro de componentes de servidor. */
export function T({ k, vars }: { k: MessageKey; vars?: Record<string, string | number> }) {
  return useT()(k, vars);
}

/** Fecha y hora en la zona del negocio, formateada según el idioma elegido. */
export function LocalDateTime({ value, dateStyle = 'medium' }: { value: string | Date; dateStyle?: 'medium' | 'long' }) {
  return formatBusinessDateTime(value, dateStyle, useLocale());
}

/** Botón ES / EN. `tone` adapta los colores al fondo (oscuro o claro). */
export function LanguageSwitcher({ tone = 'dark' }: { tone?: 'dark' | 'light' }) {
  const locale = useLocale();
  const t = useT();

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const base = 'rounded-full px-2.5 py-1 text-xs font-bold transition';
  const active = tone === 'dark' ? 'bg-white text-[#24105b]' : 'bg-[#24105b] text-white';
  const inactive = tone === 'dark' ? 'text-white/75 hover:text-white' : 'text-[#38265e] hover:bg-[#24105b]/10';

  return (
    <div
      role="group"
      aria-label={t('lang.label')}
      className={`inline-flex items-center gap-1 rounded-full p-0.5 ${tone === 'dark' ? 'bg-white/10' : 'border border-[#24105b]/15 bg-white'}`}
    >
      <Languages className={`ml-1.5 size-3.5 ${tone === 'dark' ? 'text-white/70' : 'text-[#38265e]'}`} aria-hidden />
      {(['es', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={locale === l}
          onClick={() => setLocale(l)}
          className={`${base} ${locale === l ? active : inactive}`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
