'use client';

import {
  Check,
  ChevronDown,
  CircleCheck,
  CircleX,
  Copy,
  ExternalLink,
  Info,
  LoaderCircle,
  QrCode,
  ReceiptText,
  TriangleExclamationPoint,
  X,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useEffect, useRef, useState } from 'react';

import { formatBusinessDateTime } from '@/lib/business-time';
import { useLocale, useT } from '@/lib/i18n/client';
import { formatUsdc } from '@/lib/solana';
import type { CheckoutResponse, VerifyResponse } from '@/types/api';

import { WalletPay } from './wallet-pay';

const POLL_INTERVAL_MS = 3000;

interface PaymentModalProps {
  checkout: CheckoutResponse;
  onPaid: () => void;
  onClose: () => void;
}

type PaidResult = Extract<VerifyResponse, { status: 'PAID' }>;

/**
 * Contenido del QR. Con HTTPS es una "transaction request" (/api/pay/<id>): la
 * wallet le pide la transacción al servidor, que incluye el memo y la reference.
 * Sin HTTPS (desarrollo local) las wallets no pueden llamar al servidor, así que
 * se usa la "transfer request", donde la wallet arma la transacción.
 */
function paymentQr(checkout: CheckoutResponse) {
  if (typeof window === 'undefined' || window.location.protocol !== 'https:') {
    return { value: checkout.solanaPayUrl, transactionRequest: false };
  }
  return { value: `solana:${window.location.origin}/api/pay/${checkout.orderId}`, transactionRequest: true };
}

export function PaymentModal({ checkout, onPaid, onClose }: PaymentModalProps) {
  const t = useT();
  // El modal solo se monta en el navegador (tras un clic), así que se puede leer window.
  const [qr] = useState(() => paymentQr(checkout));
  const [qrOpenByDefault] = useState(
    () => typeof navigator !== 'undefined' && !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent),
  );
  const [paid, setPaid] = useState<PaidResult | null>(null);
  const [failed, setFailed] = useState(false);
  const [networkIssue, setNetworkIssue] = useState(false);
  /** Explorer de una transferencia del monto exacto pero sin los datos del pedido. */
  const [unlinkedUrl, setUnlinkedUrl] = useState<string | null>(null);
  const onPaidRef = useRef(onPaid);

  useEffect(() => {
    onPaidRef.current = onPaid;
  }, [onPaid]);

  // Polling a /api/verify cada 3 s. Se usa setTimeout encadenado (no
  // setInterval) para que nunca haya dos verificaciones en vuelo a la vez.
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function poll() {
      try {
        const res = await fetch('/api/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId: checkout.orderId }),
        });
        if (cancelled) return;

        if (res.ok) {
          const data = (await res.json()) as VerifyResponse;
          if (cancelled) return;
          setNetworkIssue(false);
          if (data.status === 'PAID') {
            setPaid(data);
            onPaidRef.current();
            return; // fin del polling
          }
          if (data.status === 'FAILED') {
            setFailed(true);
            return;
          }
          if (data.unlinkedPayment) setUnlinkedUrl(data.unlinkedPayment.explorerUrl);
        } else {
          // 503 (RPC caído) o 5xx: seguir intentando.
          setNetworkIssue(res.status >= 500);
        }
      } catch {
        if (!cancelled) setNetworkIssue(true);
      }
      if (!cancelled) timer = setTimeout(poll, POLL_INTERVAL_MS);
    }

    timer = setTimeout(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [checkout.orderId]);

  // Cerrar con Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-title"
        className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-zinc-900"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={t('common.close')}
          className="absolute top-4 right-4 rounded-full p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
        >
          <X className="size-5" />
        </button>

        {paid ? (
          <Receipt checkout={checkout} paid={paid} onClose={onClose} />
        ) : failed ? (
          <div className="py-6 text-center">
            <CircleX className="mx-auto size-12 text-red-600" aria-hidden />
            <h2 id="payment-title" className="mt-3 text-xl font-semibold">
              {t('pay.failedTitle')}
            </h2>
            <p className="mt-2 text-sm text-zinc-500">{t('pay.failedText')}</p>
          </div>
        ) : (
          <>
            <h2 id="payment-title" className="text-xl font-semibold">
              {t('pay.title')}
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              {t('pay.subtitle')} <strong>Devnet</strong>.
            </p>

            <p className="mt-5 text-center text-3xl font-bold tabular-nums">
              {formatUsdc(checkout.totalUsdc)} <span className="text-lg font-medium">{checkout.currency}</span>
            </p>

            <div className="mt-4">
              <WalletPay solanaPayUrl={checkout.solanaPayUrl} />
            </div>

            {/*
              QR para pagar desde el celular. Abierto por defecto en la computadora; en el celular
              se paga con el botón de arriba (no se puede escanear la propia pantalla).
            */}
            <details open={qr.transactionRequest && qrOpenByDefault} className="group mt-4 rounded-lg border border-zinc-200 dark:border-zinc-800">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2">
                  <QrCode className="size-4" aria-hidden />
                  {t(qr.transactionRequest ? 'pay.qrTitle' : 'pay.showQr')}
                </span>
                <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="px-3 pb-3">
                {qr.transactionRequest ? (
                  <p className="mt-1 text-center text-xs text-zinc-600 dark:text-zinc-400">{t('pay.qrHint')}</p>
                ) : (
                  <p className="mt-1 flex items-start gap-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    <TriangleExclamationPoint className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <span>{t('pay.qrWarning')}</span>
                  </p>
                )}
                <div className="mt-3 flex justify-center">
                  <div className="rounded-xl bg-white p-3 ring-1 ring-zinc-200">
                    <QRCodeSVG value={qr.value} size={200} level="M" marginSize={0} />
                  </div>
                </div>
              </div>
            </details>

            {/*
              No se ofrece el enlace `solana:` (deep link): en las pruebas, Phantom lo abrió como un
              envío común, sin memo ni reference, y esos pagos no se pueden confirmar.
            */}

            {unlinkedUrl ? (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200"
              >
                <p className="flex items-start gap-2 font-medium">
                  <TriangleExclamationPoint className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {t('pay.unlinked.title')}
                </p>
                <p className="mt-1 text-xs">
                  {t('pay.unlinked.text')}{' '}
                  <a href={unlinkedUrl} target="_blank" rel="noopener noreferrer" className="font-medium underline">
                    {t('pay.unlinked.link')}
                  </a>
                  . {t('pay.unlinked.hint')}
                </p>
              </div>
            ) : (
              <p className="mt-4 flex items-start gap-2 rounded-lg bg-zinc-100 p-3 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  {t('pay.hint')}
                </span>
              </p>
            )}

            <div
              className="mt-4 flex items-center justify-center gap-2 text-sm text-zinc-600 dark:text-zinc-400"
              aria-live="polite"
            >
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
              {networkIssue ? t('pay.networkIssue') : t('pay.waiting')}
            </div>

            <HashBox hash={checkout.orderHash} />

            <p className="mt-3 text-xs text-zinc-500">{t('pay.privacy')}</p>
          </>
        )}
      </div>
    </div>
  );
}

function Receipt({ checkout, paid, onClose }: { checkout: CheckoutResponse; paid: PaidResult; onClose: () => void }) {
  const t = useT();
  const locale = useLocale();
  return (
    <div>
      <div className="text-center">
        <CircleCheck className="mx-auto size-14 text-emerald-600" aria-hidden />
        <h2 id="payment-title" className="mt-3 text-xl font-semibold">
          {t('pay.confirmed')}
        </h2>
        <p className="mt-1 text-2xl font-bold tabular-nums">
          {formatUsdc(checkout.totalUsdc)} {checkout.currency}
        </p>
        {paid.paidAt && (
          <p className="mt-1 text-sm text-zinc-500">{formatBusinessDateTime(paid.paidAt, 'medium', locale)}</p>
        )}
      </div>

      <dl className="mt-6 space-y-3 text-sm">
        <div>
          <dt className="text-zinc-500">{t('pay.order')}</dt>
          <dd className="font-mono break-all">{checkout.orderId}</dd>
        </div>
        <div>
          <dt className="text-zinc-500">{t('pay.signature')}</dt>
          <dd className="font-mono break-all">{paid.signature}</dd>
        </div>
      </dl>

      <HashBox hash={paid.orderHash} />

      <p className="mt-3 text-xs text-zinc-500">
        {t('pay.memoHint')}
      </p>
      <p className="mt-2 text-xs text-zinc-500">{t('pay.privacy')}</p>

      <a
        href={`/pedido/${checkout.orderId}`}
        target="_blank"
        rel="noopener"
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-3 font-medium text-white hover:bg-violet-700"
      >
        <ReceiptText className="size-4" aria-hidden /> {t('pay.viewReceipt')}
      </a>
      <p className="mt-2 text-center text-xs text-zinc-500">
        {t('pay.savedHint')}
      </p>
      <a
        href={paid.explorerUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-300 px-4 py-2.5 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
      >
        {t('common.viewOnExplorer')} <ExternalLink className="size-4" aria-hidden />
      </a>
      <button
        type="button"
        onClick={onClose}
        className="mt-2 w-full rounded-lg px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
      >
        {t('pay.backToStore')}
      </button>
    </div>
  );
}

function HashBox({ hash }: { hash: string }) {
  const t = useT();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(hash);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Portapapeles no disponible (p. ej. http sin TLS): el hash sigue visible.
    }
  }

  return (
    <div className="mt-5 rounded-lg bg-zinc-100 p-3 dark:bg-zinc-800">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-500">{t('common.integrityHash')}</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1 text-xs text-violet-600 hover:underline"
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? t('common.copied') : t('common.copy')}
        </button>
      </div>
      <p className="mt-1 font-mono text-xs break-all">{hash}</p>
    </div>
  );
}
