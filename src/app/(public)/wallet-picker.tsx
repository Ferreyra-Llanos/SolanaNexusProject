'use client';

/**
 * Selector de wallets del navegador (Wallet Standard), compartido por
 * "Pagar con mi wallet" y "Mis compras".
 *  - Muestra un botón por cada wallet instalada que soporte `feature`.
 *  - En el celular, fuera de la app de la wallet, ofrece abrir la página
 *    dentro de Phantom (ahí la wallet sí está disponible).
 */
import { useConnect, useWallets, type UiWallet, type UiWalletAccount } from '@wallet-standard/react';
import { LoaderCircle, Wallet } from 'lucide-react';
import { useState } from 'react';

import { useT } from '@/lib/i18n/client';

export const DEVNET_CHAIN = 'solana:devnet' as const;

export type WalletFeature = 'solana:signTransaction' | 'solana:signMessage';

export function useWalletsWith(feature: WalletFeature) {
  return useWallets().filter((w) => w.chains.includes(DEVNET_CHAIN) && w.features.includes(feature));
}

export function WalletPicker({
  feature,
  prompt,
  mobileHint,
  onConnected,
}: {
  feature: WalletFeature;
  prompt: string;
  /** Texto bajo "Abrir en Phantom" en el celular (qué hacer al llegar). */
  mobileHint: string;
  onConnected: (account: UiWalletAccount) => void;
}) {
  const wallets = useWalletsWith(feature);
  const t = useT();

  if (wallets.length === 0) {
    const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile && typeof window !== 'undefined') {
      const phantomBrowse = `https://phantom.app/ul/browse/${encodeURIComponent(window.location.href)}?ref=${encodeURIComponent(window.location.origin)}`;
      return (
        <div className="space-y-2 text-center">
          <a
            href={phantomBrowse}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-700"
          >
            <Wallet className="size-4" aria-hidden /> {t('wallet.openInPhantom')}
          </a>
          <p className="text-xs text-zinc-500">{mobileHint}</p>
        </div>
      );
    }
    return (
      <p className="text-center text-xs text-zinc-500">
        {t('wallet.install')}
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-center text-xs text-zinc-500">{prompt}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {wallets.map((wallet) => (
          <ConnectButton key={wallet.name} wallet={wallet} onConnected={onConnected} />
        ))}
      </div>
    </div>
  );
}

function ConnectButton({ wallet, onConnected }: { wallet: UiWallet; onConnected: (a: UiWalletAccount) => void }) {
  const [isConnecting, connect] = useConnect(wallet);
  const [error, setError] = useState<string | null>(null);
  const t = useT();

  async function handleClick() {
    setError(null);
    try {
      const existing = wallet.accounts.find((a) => a.chains.includes(DEVNET_CHAIN));
      const accounts = existing ? [existing] : await connect();
      const account = accounts.find((a) => a.chains.includes(DEVNET_CHAIN)) ?? accounts[0];
      if (account) onConnected(account);
      else setError(t('wallet.noAccount'));
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      setError(/reject|denied|cancel/i.test(message) ? t('wallet.connectCancelled') : t('wallet.connectFailed'));
    }
  }

  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        onClick={handleClick}
        disabled={isConnecting}
        className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
      >
        {isConnecting ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
        ) : wallet.icon ? (
          // eslint-disable-next-line @next/next/no-img-element -- ícono data: provisto por la wallet
          <img src={wallet.icon} alt="" className="size-4" />
        ) : (
          <Wallet className="size-4" aria-hidden />
        )}
        {wallet.name}
      </button>
      {error && (
        <p role="alert" className="mt-1 max-w-56 text-center text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
