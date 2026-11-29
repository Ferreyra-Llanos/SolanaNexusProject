'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { Bot, LoaderCircle, Search, SendHorizontal, Sparkles, Square, User, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import type { PublicNexUIMessage } from '@/app/api/nex/route';
import { useLocale, useT, type Translate } from '@/lib/i18n/client';
import { localizeApiError, type Locale, type MessageKey } from '@/lib/i18n/messages';

const TOOL_LABELS: Record<string, MessageKey> = {
  'tool-searchProducts': 'nex.tool.products',
  'tool-searchStores': 'nex.tool.stores',
  'tool-getStoreCatalog': 'nex.tool.catalog',
};

/** Quita restos de Markdown y convierte las rutas /tienda/<slug> en enlaces. */
function linkify(text: string): ReactNode[] {
  const parts = text.replace(/\*\*|__|^#+\s*/gm, '').split(/(\/tienda\/[a-z0-9]+(?:-[a-z0-9]+)*)/g);
  return parts.map((part, i) =>
    /^\/tienda\/[a-z0-9-]+$/.test(part) ? (
      <Link key={i} href={part} className="font-medium text-violet-700 underline dark:text-violet-300">
        {part}
      </Link>
    ) : (
      part
    ),
  );
}

function errorMessage(error: Error, t: Translate, locale: Locale): string {
  try {
    const body = JSON.parse(error.message) as { error?: { code?: string; message?: string } };
    if (body.error?.message) return localizeApiError(locale, { code: body.error.code ?? '', message: body.error.message });
  } catch {
    // no es JSON
  }
  return t('nex.error');
}

/**
 * Nex para clientes: botón flotante con un chat que busca productos y tiendas
 * en el catálogo público. `storeSlug` indica la tienda que el cliente está viendo.
 */
export function NexWidget({ storeSlug, storeName }: { storeSlug?: string; storeName?: string }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const t = useT();
  const locale = useLocale();
  const transport = useMemo(
    () => new DefaultChatTransport<PublicNexUIMessage>({ api: '/api/nex', body: { storeSlug, locale } }),
    [storeSlug, locale],
  );
  const { messages, sendMessage, status, stop, error } = useChat<PublicNexUIMessage>({ transport });
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = status === 'submitted' || status === 'streaming';

  const suggestions = storeName
    ? [t('nex.s.store1', { name: storeName }), t('nex.s.store2'), t('nex.s.store3')]
    : [t('nex.s.dir1'), t('nex.s.dir2'), t('nex.s.dir3')];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, open]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    sendMessage({ text: trimmed });
    setInput('');
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed right-4 bottom-4 z-[25] inline-flex items-center gap-2 rounded-full bg-violet-600 px-4 py-3 font-medium text-white shadow-lg hover:bg-violet-700"
      >
        <Sparkles className="size-5" aria-hidden />
        {t('nex.open')}
      </button>
    );
  }

  return (
    <section
      aria-label={t('nex.ariaLabel')}
      className="fixed inset-x-2 bottom-2 z-[25] flex h-[min(560px,calc(100vh-1rem))] flex-col rounded-2xl border border-zinc-200 bg-white text-zinc-900 shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-4 sm:w-96 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <header className="flex items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <div className="flex items-center gap-2">
          <span className="flex size-8 items-center justify-center rounded-full bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300">
            <Bot className="size-4" aria-hidden />
          </span>
          <div>
            <p className="font-semibold leading-tight">Nex</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-300">{t('nex.subtitle')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label={t('nex.close')}
          className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <X className="size-5" />
        </button>
      </header>

      <div className="flex-1 space-y-3 overflow-y-auto p-3" aria-live="polite">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <Search className="size-8 text-violet-600 dark:text-violet-300" aria-hidden />
            <p className="text-sm text-zinc-600 dark:text-zinc-200">{t('nex.greeting')}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="rounded-full border border-zinc-300 px-3 py-1 text-xs text-zinc-800 hover:bg-zinc-100 dark:border-zinc-600 dark:text-zinc-100 dark:hover:bg-zinc-800"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => {
          const isUser = message.role === 'user';
          return (
            <div key={message.id} className={`flex gap-2 ${isUser ? 'flex-row-reverse' : ''}`}>
              <div
                className={`flex size-7 shrink-0 items-center justify-center rounded-full ${
                  isUser ? 'bg-zinc-200 dark:bg-zinc-700 dark:text-zinc-100' : 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300'
                }`}
              >
                {isUser ? <User className="size-3.5" aria-hidden /> : <Bot className="size-3.5" aria-hidden />}
              </div>
              <div className={`flex max-w-[85%] flex-col gap-1.5 ${isUser ? 'items-end' : ''}`}>
                {message.parts.map((part, i) => {
                  const key = `${message.id}-${i}`;
                  if (part.type === 'text') {
                    return (
                      <div
                        key={key}
                        className={`rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap ${
                          isUser ? 'bg-violet-600 text-white dark:bg-violet-500' : 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100'
                        }`}
                      >
                        {isUser ? part.text : linkify(part.text)}
                      </div>
                    );
                  }
                  if (part.type in TOOL_LABELS && 'state' in part) {
                    const done = part.state === 'output-available' || part.state === 'output-error';
                    return (
                      <div key={key} className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-300">
                        {done ? <Search className="size-3" aria-hidden /> : <LoaderCircle className="size-3 animate-spin" aria-hidden />}
                        {t(TOOL_LABELS[part.type])}
                        {done ? ' ✓' : '…'}
                      </div>
                    );
                  }
                  return null;
                })}
              </div>
            </div>
          );
        })}

        {status === 'submitted' && (
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-300">
            <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> {t('nex.searching')}
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-2.5 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
            {errorMessage(error, t, locale)}
          </p>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
        className="flex gap-2 border-t border-zinc-200 p-2.5 dark:border-zinc-800"
      >
        <label htmlFor="nex-input" className="sr-only">
          {t('nex.inputLabel')}
        </label>
        <input
          id="nex-input"
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t('nex.placeholder')}
          autoComplete="off"
          maxLength={500}
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-500 dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-400"
        />
        {busy ? (
          <button type="button" onClick={() => stop()} aria-label={t('nex.stop')} className="rounded-lg bg-zinc-200 px-3 dark:bg-zinc-700">
            <Square className="size-4" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label={t('nex.send')}
            className="rounded-lg bg-violet-600 px-3 text-white hover:bg-violet-700 disabled:opacity-40 dark:bg-violet-500 dark:hover:bg-violet-400"
          >
            <SendHorizontal className="size-4" />
          </button>
        )}
      </form>
    </section>
  );
}
