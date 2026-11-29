'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

import { PaymentModal } from '../../tienda/[slug]/payment-modal';
import { formatBusinessDateTime } from '@/lib/business-time';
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
          Comprobar si llegó el pago
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className="rounded-full bg-violet-700 px-4 py-2 text-sm font-semibold text-white hover:bg-violet-800">
          Retomar el pago
        </button>
      )}
      <span className="text-sm text-zinc-600 dark:text-zinc-400">
        {expired ? 'La reserva venció; solo se comprobarán pagos ya enviados.' : `Puedes pagar hasta ${formatBusinessDateTime(expiresAt)}.`}
      </span>
      {open && (
        <PaymentModal checkout={checkout} onPaid={() => router.refresh()} onClose={() => setOpen(false)} />
      )}
      <span className="sr-only">Pago de {storeName}</span>
    </div>
  );
}
