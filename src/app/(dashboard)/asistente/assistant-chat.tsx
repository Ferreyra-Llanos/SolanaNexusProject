'use client';

import { useChat } from '@ai-sdk/react';
import { Bot, Database, LoaderCircle, SendHorizontal, Square, User } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { AssistantUIMessage } from '@/app/api/chat/route';
import { useLocale, useT, type Translate } from '@/lib/i18n/client';
import { localizeApiError, type Locale, type MessageKey } from '@/lib/i18n/messages';

const SUGGESTIONS: MessageKey[] = ['assist.s1', 'assist.s2', 'assist.s3'];

const TOOL_LABELS: Record<string, MessageKey> = {
  'tool-getSalesSummary': 'assist.tool.summary',
  'tool-getTopProducts': 'assist.tool.top',
  'tool-getLowStockProducts': 'assist.tool.stock',
  'tool-getSalesPerformance': 'assist.tool.performance',
  'tool-getCustomerSummary': 'assist.tool.customers',
  'tool-getTopCustomers': 'assist.tool.topCustomers',
};

/** Muestra el mensaje del servidor (p. ej. límite de preguntas) si viene en JSON. */
function errorMessage(error: Error, t: Translate, locale: Locale): string {
  try {
    const body = JSON.parse(error.message) as { error?: { code?: string; message?: string } };
    if (body.error?.message) return localizeApiError(locale, { code: body.error.code ?? '', message: body.error.message });
  } catch {
    // no es JSON
  }
  return t('assist.error');
}

export function AssistantChat() {
  const [input, setInput] = useState('');
  const t = useT();
  const locale = useLocale();
  const { messages, sendMessage, status, stop, error } = useChat<AssistantUIMessage>();
  const bottomRef = useRef<HTMLDivElement>(null);
  const busy = status === 'submitted' || status === 'streaming';

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || busy) return;
    sendMessage({ text: trimmed });
    setInput('');
  }

  return (
    <div className="flex h-[70vh] flex-col rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center gap-3 rounded-t-xl bg-[#24105b] px-5 py-4 text-white">
        <span className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-[#ffaf55]"><Bot className="size-5" aria-hidden /></span>
        <div><p className="font-bold">Nex</p><p className="text-xs text-white/65">{t('assist.subtitle')}</p></div>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-4 text-center">
            <Bot className="size-10 text-violet-600" aria-hidden />
            <p className="text-zinc-500">{t('assist.greeting')}</p>
            <div className="flex flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(t(s))}
                  className="rounded-full border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  {t(s)}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((message) => {
          const isUser = message.role === 'user';
          return (
            <div key={message.id} className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
              <div
                className={`flex size-8 shrink-0 items-center justify-center rounded-full ${
                  isUser ? 'bg-zinc-200 dark:bg-zinc-700' : 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300'
                }`}
              >
                {isUser ? <User className="size-4" aria-hidden /> : <Bot className="size-4" aria-hidden />}
              </div>
              <div className={`flex max-w-[80%] flex-col gap-2 ${isUser ? 'items-end' : ''}`}>
                {message.parts.map((part, i) => {
                  const key = `${message.id}-${i}`;
                  if (part.type === 'text') {
                    return (
                      <div
                        key={key}
                        className={`rounded-2xl px-4 py-2 whitespace-pre-wrap ${
                          isUser ? 'bg-violet-600 text-white' : 'bg-zinc-100 dark:bg-zinc-800'
                        }`}
                      >
                        {isUser ? part.text : part.text.replace(/\*\*|__|^#+\s*/gm, '')}
                      </div>
                    );
                  }
                  if (part.type in TOOL_LABELS && 'state' in part) {
                    const done = part.state === 'output-available';
                    const failed = part.state === 'output-error';
                    return (
                      <div key={key} className="inline-flex items-center gap-2 text-xs text-zinc-500">
                        {done || failed ? (
                          <Database className="size-3.5" aria-hidden />
                        ) : (
                          <LoaderCircle className="size-3.5 animate-spin" aria-hidden />
                        )}
                        {t(TOOL_LABELS[part.type])}
                        {done ? ' ✓' : failed ? ' (error)' : '…'}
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
          <div className="flex items-center gap-2 text-sm text-zinc-500">
            <LoaderCircle className="size-4 animate-spin" aria-hidden /> {t('assist.thinking')}
          </div>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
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
        className="flex flex-wrap gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800"
      >
        <p className="w-full text-xs text-zinc-500">
          {t('assist.noSecrets')}
        </p>
        <label htmlFor="chat-input" className="sr-only">
          {t('assist.inputLabel')}
        </label>
        <input
          id="chat-input"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={t('assist.placeholder')}
          autoComplete="off"
          maxLength={1000}
          className="min-w-0 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-800"
        />
        {busy ? (
          <button
            type="button"
            onClick={() => stop()}
            aria-label={t('nex.stop')}
            className="rounded-lg bg-zinc-200 px-3 hover:bg-zinc-300 dark:bg-zinc-700"
          >
            <Square className="size-4" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label={t('nex.send')}
            className="rounded-lg bg-violet-600 px-3 text-white hover:bg-violet-700 disabled:opacity-40"
          >
            <SendHorizontal className="size-4" />
          </button>
        )}
      </form>
    </div>
  );
}
