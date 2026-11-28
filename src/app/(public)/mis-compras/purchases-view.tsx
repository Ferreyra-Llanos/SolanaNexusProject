'use client';

import { getBase64Decoder } from '@solana/kit';
import { useSignMessage } from '@solana/react';
import type { UiWalletAccount } from '@wallet-standard/react';
import { ChevronRight, LoaderCircle, PenLine, ReceiptText } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';

import type { PurchasesResponse } from '@/app/api/mis-compras/route';
import { buildPurchasesMessage } from '@/lib/purchases-message';
import { formatUsdc } from '@/lib/solana';
import type { ApiErrorBody } from '@/types/api';

import { WalletPicker } from '../wallet-picker';

export function PurchasesView({ currency }: { currency: string }) {
  const [account, setAccount] = useState<UiWalletAccount | null>(null);

  if (!account) {
    return (
      <div className="mt-6 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <WalletPicker
          feature="solana:signMessage"
          prompt="Conecta la wallet con la que pagaste:"
          mobileHint={'Se abre dentro de la app de Phantom. Ahí toca "Phantom" y firma el mensaje para ver tus compras.'}
          onConnected={setAccount}
        />
      </div>
    );
  }
  return <SignedPurchases key={account.address} account={account} currency={currency} onReset={() => setAccount(null)} />;
}

function SignedPurchases({
  account,
  currency,
  onReset,
}: {
  account: UiWalletAccount;
  currency: string;
  onReset: () => void;
}) {
  const signMessage = useSignMessage(account);
  const [state, setState] = useState<'idle' | 'signing' | 'loading'>('idle');
  const [purchases, setPurchases] = useState<PurchasesResponse['purchases'] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const short = `${account.address.slice(0, 4)}…${account.address.slice(-4)}`;

  async function load() {
    setError(null);
    setState('signing');
    try {
      const issuedAt = new Date().toISOString();
      const message = new TextEncoder().encode(
        buildPurchasesMessage({ address: account.address, host: window.location.host, issuedAt }),
      );
      const { signature } = await signMessage({ message });

      setState('loading');
      const res = await fetch('/api/mis-compras', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ address: account.address, issuedAt, signature: getBase64Decoder().decode(signature) }),
      });
      const data = (await res.json()) as PurchasesResponse | ApiErrorBody;
      if (!res.ok || 'error' in data) {
        setError('error' in data ? data.error.message : 'No se pudieron cargar tus compras.');
      } else {
        setPurchases(data.purchases);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(/reject|denied|cancel/i.test(message) ? 'Cancelaste la firma.' : 'No se pudo firmar el mensaje con tu wallet.');
    } finally {
      setState('idle');
    }
  }

  return (
    <div className="mt-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white p-4 text-sm dark:border-zinc-800 dark:bg-zinc-900">
        <span>
          Wallet conectada: <span className="font-mono">{short}</span>
        </span>
        <button type="button" onClick={onReset} className="text-zinc-500 underline hover:text-zinc-700 dark:hover:text-zinc-300">
          usar otra wallet
        </button>
      </div>

      {purchases === null && (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 text-center dark:border-zinc-800 dark:bg-zinc-900">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            Para mostrarte tus compras, firma un mensaje que confirma que la wallet es tuya. Firmar no mueve dinero ni
            autoriza ningún pago.
          </p>
          <button
            type="button"
            onClick={load}
            disabled={state !== 'idle'}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {state === 'idle' ? <PenLine className="size-4" aria-hidden /> : <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            {state === 'signing' ? 'Firma el mensaje en tu wallet…' : state === 'loading' ? 'Buscando tus compras…' : 'Firmar y ver mis compras'}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      )}

      {purchases !== null &&
        (purchases.length === 0 ? (
          <div className="rounded-xl border border-zinc-200 bg-white p-8 text-center dark:border-zinc-800 dark:bg-zinc-900">
            <ReceiptText className="mx-auto size-8 text-zinc-400" aria-hidden />
            <p className="mt-2 text-zinc-500">No encontramos compras pagadas con esta wallet.</p>
            <p className="mt-1 text-xs text-zinc-500">
              Los pagos hechos con &quot;Enviar&quot; de la wallet (sin los datos del pedido) no aparecen aquí.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-900">
            {purchases.map((p) => (
              <li key={p.orderId}>
                <Link
                  href={`/pedido/${p.orderId}`}
                  className="flex items-center gap-3 p-4 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.storeName}</p>
                    <p className="truncate text-sm text-zinc-500">{p.summary}</p>
                    <p className="text-xs text-zinc-500">
                      {new Date(p.paidAt).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' })}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">
                    {formatUsdc(p.totalUsdc)} {currency}
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-zinc-400" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
