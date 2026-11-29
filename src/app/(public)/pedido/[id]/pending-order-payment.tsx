'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { PaymentModal } from '../../tienda/[slug]/payment-modal';
import { formatBusinessDateTime } from '@/lib/business-time';
import { useLocale, useT } from '@/lib/i18n/client';
import type { CheckoutResponse } from '@/types/api';

export function PendingOrderPayment({
  checkout,
  expiresAt,
  storeName,
}: {
  checkout: CheckoutResponse;
  expiresAt: string;
  storeName: string;
}) {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    const remaining = Date.parse(expiresAt) - Date.now();
    const timer = setTimeout(() => setExpired(true), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [expiresAt]);

  async function verifyLatePayment() {
    await fetch('/api/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId: checkout.orderId }),
    });
    router.refresh();
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 print:hidden">
      {expired ? (
        <button type="button" onClick={verifyLatePayment} className="rounded-full bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800">
          {t('pending.check')}
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="rounded-full bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800">
          {t('pending.resume')}
        </button>
      )}
      <span className="text-sm text-zinc-600 dark:text-zinc-400">
        {expired ? t('pending.expired') : t('pending.until', { date: formatBusinessDateTime(expiresAt, 'medium', locale) })}
      </span>
      {open && (
        <PaymentModal checkout={checkout} onPaid={() => router.refresh()} onClose={() => setOpen(false)} />
      )}
      <span className="sr-only">{t('pending.srStore', { name: storeName })}</span>
    </div>
  );
}
