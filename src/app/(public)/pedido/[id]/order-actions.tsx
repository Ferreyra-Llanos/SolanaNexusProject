'use client';

import { Check, Link2, Printer, ReceiptText } from 'lucide-react';
import { useState } from 'react';

import { useT } from '@/lib/i18n/client';
import { readSavedOrders, saveOrder, type SavedOrder } from '@/lib/my-orders';

/** Copiar enlace, imprimir / guardar como PDF y guardar en "Mis pedidos". */
export function OrderActions({ order }: { order: SavedOrder }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState<boolean | null>(null);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // portapapeles no disponible: el enlace sigue en la barra del navegador
    }
  }

  function addToMyOrders() {
    // Se conserva la fecha original si ya estaba guardado.
    const existing = readSavedOrders().find((o) => o.orderId === order.orderId);
    setSaved(saveOrder(existing ?? order));
  }

  const button =
    'inline-flex items-center gap-2 rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800';

  return (
    <div className="flex flex-wrap gap-2 print:hidden">
      <button type="button" onClick={copyLink} className={button}>
        {copied ? <Check className="size-4" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
        {copied ? t('order.linkCopied') : t('order.copyLink')}
      </button>
      <button type="button" onClick={() => window.print()} className={button}>
        <Printer className="size-4" aria-hidden /> {t('order.print')}
      </button>
      <button type="button" onClick={addToMyOrders} className={button}>
        <ReceiptText className="size-4" aria-hidden />
        {saved === null ? t('order.save') : saved ? t('order.saved') : t('order.saveBlocked')}
      </button>
    </div>
  );
}
