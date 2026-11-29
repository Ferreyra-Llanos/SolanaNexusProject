'use client';

import { BadgeCheck, CircleX, LoaderCircle, ShieldCheck } from 'lucide-react';
import { useState } from 'react';

import { useT } from '@/lib/i18n/client';
import type { MessageKey } from '@/lib/i18n/messages';
import { generateOrderHash, getRpc, verifySolanaTransaction } from '@/lib/solana';
import type { OrderItem } from '@/types/database';

/**
 * Verificación independiente del comprobante, hecha en el navegador de quien
 * lo mira (no confía en nuestro servidor):
 *  1. Recalcula el SHA-256 del detalle del pedido y lo compara con el hash.
 *  2. Busca en Solana la transacción de esa orden y comprueba destinatario,
 *     monto y que el Memo sea ese mismo hash.
 */
export interface VerifiableOrder {
  storeId: string;
  referenceKey: string;
  recipientAddress: string;
  totalUsdc: string;
  items: OrderItem[];
  orderHash: string;
  txSignature: string;
}

type Check = { ok: boolean; label: MessageKey; detail?: string };

export function OrderVerify({ order }: { order: VerifiableOrder }) {
  const t = useT();
  const [running, setRunning] = useState(false);
  const [checks, setChecks] = useState<Check[] | null>(null);

  async function run() {
    setRunning(true);
    const results: Check[] = [];
    try {
      const recomputed = await generateOrderHash({
        storeId: order.storeId,
        referenceKey: order.referenceKey,
        recipientAddress: order.recipientAddress,
        totalUsdc: order.totalUsdc,
        items: order.items,
      });
      const hashOk = recomputed === order.orderHash;
      results.push({
        ok: hashOk,
        label: hashOk ? 'verify.hashOk' : 'verify.hashBad',
      });

      const result = await verifySolanaTransaction(
        getRpc(),
        order.referenceKey,
        order.recipientAddress,
        order.totalUsdc,
        recomputed,
      );
      const chainOk = result.status === 'CONFIRMED' && result.signature === order.txSignature;
      results.push({
        ok: chainOk,
        label: chainOk ? 'verify.chainOk' : 'verify.chainBad',
        detail: !chainOk && result.status === 'INVALID' ? result.reason : undefined,
      });
    } catch (error) {
      results.push({
        ok: false,
        label: 'verify.rpcError',
        detail: error instanceof Error ? error.message : undefined,
      });
    }
    setChecks(results);
    setRunning(false);
  }

  const allOk = checks?.every((c) => c.ok);

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-5 print:border-0 dark:border-zinc-800 dark:bg-zinc-900">
      <h2 className="flex items-center gap-2 font-semibold">
        <ShieldCheck className="size-5 text-emerald-600" aria-hidden /> {t('verify.title')}
      </h2>
      <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
        {t('verify.text')}
      </p>

      {checks && (
        <ul className="mt-4 space-y-2" aria-live="polite">
          {checks.map((c) => (
            <li key={c.label} className="flex items-start gap-2 text-sm">
              {c.ok ? (
                <BadgeCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
              ) : (
                <CircleX className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden />
              )}
              <span>
                <span className="sr-only">{c.ok ? t('verify.srOk') : t('verify.srError')}</span>
                {t(c.label)}
                {c.detail && <span className="block text-xs text-zinc-500">{c.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
      {allOk && (
        <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
          {t('verify.authentic')}
        </p>
      )}

      <button
        type="button"
        onClick={run}
        disabled={running}
        className="mt-4 inline-flex items-center gap-2 rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50 print:hidden dark:border-zinc-700 dark:hover:bg-zinc-800"
      >
        {running && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
        {checks ? t('verify.again') : t('verify.run')}
      </button>
    </section>
  );
}
