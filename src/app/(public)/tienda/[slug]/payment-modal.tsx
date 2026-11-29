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

import { formatUsdc } from '@/lib/solana';
import type { CheckoutResponse, VerifyResponse } from '@/types/api';

import { WalletPay } from './wallet-pay';

const POLL_INTERVAL_MS = 3000;

/** Transparencia con el comprador sobre las estadísticas de clientes (Nivel 2). */
const PRIVACY_NOTICE =
  'Privacidad: la tienda registra un código anónimo de tu billetera (no su dirección) para saber si vuelves a comprar.';

interface PaymentModalProps {
  checkout: CheckoutResponse;
  onPaid: () => void;
  onClose: () => void;
}

type PaidResult = Extract<VerifyResponse, { status: 'PAID' }>;

export function PaymentModal({ checkout, onPaid, onClose }: PaymentModalProps) {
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
          aria-label="Cerrar"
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
              La orden no pudo completarse
            </h2>
            <p className="mt-2 text-sm text-zinc-500">Vuelve al carrito e inicia un nuevo pago.</p>
          </div>
        ) : (
          <>
            <h2 id="payment-title" className="text-xl font-semibold">
              Paga tu pedido
            </h2>
            <p className="mt-1 text-sm text-zinc-500">
              Paga desde este navegador con una wallet (Phantom, Solflare) configurada en <strong>Devnet</strong>.
            </p>

            <p className="mt-5 text-center text-3xl font-bold tabular-nums">
              {formatUsdc(checkout.totalUsdc)} <span className="text-lg font-medium">{checkout.currency}</span>
            </p>

            <div className="mt-4">
              <WalletPay solanaPayUrl={checkout.solanaPayUrl} />
            </div>

            {/*
              El QR (transfer request) queda como alternativa: en las pruebas, algunas wallets
              enviaron el pago sin memo ni reference y no se pudo confirmar. La solución definitiva
              es una "transaction request", que requiere el sitio desplegado con HTTPS.
            */}
            <details className="group mt-4 rounded-lg border border-zinc-200 dark:border-zinc-800">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800/60 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-2">
                  <QrCode className="size-4" aria-hidden />
                  ¿Pagas desde otro dispositivo? Mostrar QR
                </span>
                <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="px-3 pb-3">
                <p className="mt-1 flex items-start gap-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                  <TriangleExclamationPoint className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  <span>
                    Experimental: algunas wallets envían el pago sin los datos del pedido y no se confirma solo.
                    Si puedes, usa &quot;Pagar con mi wallet&quot;.
                  </span>
                </p>
                <div className="mt-3 flex justify-center">
                  <div className="rounded-xl bg-white p-3 ring-1 ring-zinc-200">
                    <QRCodeSVG value={checkout.solanaPayUrl} size={200} level="M" marginSize={0} />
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
                  Llegó una transferencia por este monto, pero sin los datos del pedido.
                </p>
                <p className="mt-1 text-xs">
                  La wallet la envió como una transferencia común, sin el código del pedido, así que no podemos
                  confirmarla automáticamente. Si fuiste tú, contacta a la tienda y comparte este enlace:{' '}
                  <a href={unlinkedUrl} target="_blank" rel="noopener noreferrer" className="font-medium underline">
                    ver la transferencia
                  </a>
                  . Para que se confirme solo, usa el botón &quot;Pagar con mi wallet&quot;.
                </p>
              </div>
            ) : (
              <p className="mt-4 flex items-start gap-2 rounded-lg bg-zinc-100 p-3 text-xs text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                <span>
                  Paga con el botón &quot;Pagar con mi wallet&quot;. No uses &quot;Enviar&quot; de tu wallet ni copies la
                  dirección: el pago llegaría sin los datos del pedido y no se confirmaría solo.
                </span>
              </p>
            )}

            <div
              className="mt-4 flex items-center justify-center gap-2 text-sm text-zinc-600 dark:text-zinc-400"
              aria-live="polite"
            >
              <LoaderCircle className="size-4 animate-spin" aria-hidden />
              {networkIssue ? 'Problemas de conexión con Solana, reintentando…' : 'Esperando confirmación del pago…'}
            </div>

            <HashBox hash={checkout.orderHash} />

            <p className="mt-3 text-xs text-zinc-500">{PRIVACY_NOTICE}</p>
          </>
        )}
      </div>
    </div>
  );
}

function Receipt({ checkout, paid, onClose }: { checkout: CheckoutResponse; paid: PaidResult; onClose: () => void }) {
  return (
    <div>
      <div className="text-center">
        <CircleCheck className="mx-auto size-14 text-emerald-600" aria-hidden />
        <h2 id="payment-title" className="mt-3 text-xl font-semibold">
          ¡Pago confirmado!
        </h2>
        <p className="mt-1 text-2xl font-bold tabular-nums">
          {formatUsdc(checkout.totalUsdc)} {checkout.currency}
        </p>
        {paid.paidAt && (
          <p className="mt-1 text-sm text-zinc-500">{new Date(paid.paidAt).toLocaleString('es')}</p>
        )}
      </div>

      <dl className="mt-6 space-y-3 text-sm">
        <div>
          <dt className="text-zinc-500">Orden</dt>
          <dd className="font-mono break-all">{checkout.orderId}</dd>
        </div>
        <div>
          <dt className="text-zinc-500">Firma de la transacción</dt>
          <dd className="font-mono break-all">{paid.signature}</dd>
        </div>
      </dl>

      <HashBox hash={paid.orderHash} />

      <p className="mt-3 text-xs text-zinc-500">
        En el explorador, el Memo de la transacción debe coincidir exactamente con este hash de integridad.
      </p>
      <p className="mt-2 text-xs text-zinc-500">{PRIVACY_NOTICE}</p>

      <a
        href={`/pedido/${checkout.orderId}`}
        target="_blank"
        rel="noopener"
        className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-3 font-medium text-white hover:bg-violet-700"
      >
        <ReceiptText className="size-4" aria-hidden /> Ver mi comprobante
      </a>
      <p className="mt-2 text-center text-xs text-zinc-500">
        Quedó guardado en <span className="font-medium">Mis pedidos</span> en este dispositivo. Guarda el enlace del
        comprobante para verlo desde cualquier lugar.
      </p>
      <a
        href={paid.explorerUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-zinc-300 px-4 py-2.5 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
      >
        Ver en Solana Explorer <ExternalLink className="size-4" aria-hidden />
      </a>
      <button
        type="button"
        onClick={onClose}
        className="mt-2 w-full rounded-lg px-4 py-2 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
      >
        Volver a la tienda
      </button>
    </div>
  );
}

function HashBox({ hash }: { hash: string }) {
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
        <span className="text-xs font-medium text-zinc-500">Hash de integridad (SHA-256)</span>
        <button
          type="button"
          onClick={copy}
          className="inline-flex items-center gap-1 text-xs text-violet-600 hover:underline"
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <p className="mt-1 font-mono text-xs break-all">{hash}</p>
    </div>
  );
}
