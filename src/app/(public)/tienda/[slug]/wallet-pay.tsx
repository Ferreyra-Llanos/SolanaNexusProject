'use client';

/**
 * "Pagar con mi wallet": paga desde una wallet del navegador (Phantom,
 * Solflare, Backpack…) sin escanear el QR. Idea tomada de la plantilla oficial
 * solana-foundation/templates/kit/nextjs, adaptada a @solana/kit v6 (la que
 * exige @solana/pay 1.x) con @wallet-standard/react y @solana/react.
 *
 * La transacción se arma con los MISMOS datos de la URL de Solana Pay del QR
 * (ver src/lib/solana-pay-tx.ts), así que /api/verify la valida igual que un
 * pago escaneado. La app nunca ve claves: firma la wallet.
 */
import { CreateTransferError } from '@solana/pay';
import { createSolanaRpc, signAndSendTransactionMessageWithSigners } from '@solana/kit';
import { useWalletAccountTransactionSendingSigner } from '@solana/react';
import { useConnect, useWallets, type UiWallet, type UiWalletAccount } from '@wallet-standard/react';
import { CircleCheck, LoaderCircle, Wallet } from 'lucide-react';
import { useState } from 'react';

import { getRpcUrl } from '@/lib/solana';
import { buildPaymentMessage } from '@/lib/solana-pay-tx';

const CHAIN = 'solana:devnet' as const;

/** Mensaje claro para los errores más comunes al pagar. */
function friendlyError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  if (error instanceof CreateTransferError) {
    switch (message) {
      case 'insufficient funds':
        return 'Tu wallet no tiene saldo suficiente en Devnet para este pago.';
      case 'sender not found':
        return 'Tu wallet no tiene SOL en Devnet. Cárgalo gratis en faucet.solana.com.';
      case 'sender not initialized':
        return 'Tu wallet no tiene USDC en Devnet. Cárgalo gratis en faucet.circle.com.';
      case 'recipient not initialized':
        return 'La billetera de la tienda todavía no puede recibir USDC. Avísale a la tienda.';
      default:
        return `No se pudo armar el pago (${message}).`;
    }
  }
  if (/reject|denied|cancel/i.test(message)) return 'Cancelaste el pago en tu wallet.';
  return 'La wallet no pudo enviar el pago. Revisa que esté en la red Devnet e intenta de nuevo.';
}

function useDevnetWallets() {
  return useWallets().filter(
    (w) => w.chains.includes(CHAIN) && w.features.includes('solana:signAndSendTransaction'),
  );
}

export function WalletPay({ solanaPayUrl, disabled }: { solanaPayUrl: string; disabled?: boolean }) {
  const wallets = useDevnetWallets();
  const [account, setAccount] = useState<UiWalletAccount | null>(null);

  if (wallets.length === 0) {
    return (
      <p className="text-center text-xs text-zinc-500">
        Para pagar desde este navegador, instala una wallet como Phantom o Solflare. También puedes escanear el QR
        con tu celular.
      </p>
    );
  }

  if (account) {
    return <PayWithAccount account={account} solanaPayUrl={solanaPayUrl} disabled={disabled} onReset={() => setAccount(null)} />;
  }

  return (
    <div className="space-y-2">
      <p className="text-center text-xs text-zinc-500">Paga desde este navegador:</p>
      <div className="flex flex-wrap justify-center gap-2">
        {wallets.map((wallet) => (
          <ConnectButton key={wallet.name} wallet={wallet} onConnected={setAccount} />
        ))}
      </div>
    </div>
  );
}

function ConnectButton({ wallet, onConnected }: { wallet: UiWallet; onConnected: (a: UiWalletAccount) => void }) {
  const [isConnecting, connect] = useConnect(wallet);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setError(null);
    try {
      const existing = wallet.accounts.find((a) => a.chains.includes(CHAIN));
      const accounts = existing ? [existing] : await connect();
      const devnetAccount = accounts.find((a) => a.chains.includes(CHAIN)) ?? accounts[0];
      if (devnetAccount) onConnected(devnetAccount);
      else setError('La wallet no compartió ninguna cuenta.');
    } catch (e) {
      setError(friendlyError(e));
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

function PayWithAccount({
  account,
  solanaPayUrl,
  disabled,
  onReset,
}: {
  account: UiWalletAccount;
  solanaPayUrl: string;
  disabled?: boolean;
  onReset: () => void;
}) {
  const signer = useWalletAccountTransactionSendingSigner(account, CHAIN);
  const [state, setState] = useState<'idle' | 'paying' | 'sent'>('idle');
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    setError(null);
    setState('paying');
    try {
      const message = await buildPaymentMessage(createSolanaRpc(getRpcUrl()), signer, solanaPayUrl);
      // La wallet firma y envía. La confirmación llega por el polling de /api/verify.
      await signAndSendTransactionMessageWithSigners(message);
      setState('sent');
    } catch (e) {
      console.error('[wallet-pay]', e);
      setError(friendlyError(e));
      setState('idle');
    }
  }

  const short = `${account.address.slice(0, 4)}…${account.address.slice(-4)}`;

  if (state === 'sent') {
    return (
      <p className="flex items-center justify-center gap-2 text-sm text-emerald-700 dark:text-emerald-400" aria-live="polite">
        <CircleCheck className="size-4" aria-hidden /> Pago enviado. Esperando la confirmación de la red…
      </p>
    );
  }

  return (
    <div className="space-y-2 text-center">
      <button
        type="button"
        onClick={pay}
        disabled={disabled || state === 'paying'}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
      >
        {state === 'paying' ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Wallet className="size-4" aria-hidden />}
        {state === 'paying' ? 'Confirma el pago en tu wallet…' : 'Pagar con mi wallet'}
      </button>
      <p className="text-xs text-zinc-500">
        Cuenta {short} ·{' '}
        <button type="button" onClick={onReset} className="underline hover:text-zinc-700 dark:hover:text-zinc-300">
          usar otra wallet
        </button>
      </p>
      {error && (
        <p role="alert" className="text-xs text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
