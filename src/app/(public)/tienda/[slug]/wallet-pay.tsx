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
import {
  createSolanaRpc,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  signTransactionMessageWithSigners,
  type Signature,
} from '@solana/kit';
import { useWalletAccountTransactionSigner } from '@solana/react';
import { useConnect, useWallets, type UiWallet, type UiWalletAccount } from '@wallet-standard/react';
import { CircleCheck, LoaderCircle, Wallet } from 'lucide-react';
import { useState } from 'react';

import { explorerTxUrl, getRpcUrl } from '@/lib/solana';
import { buildPaymentMessage } from '@/lib/solana-pay-tx';

const CHAIN = 'solana:devnet' as const;
const CONFIRM_TIMEOUT_MS = 60_000;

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
  // Se usa solana:signTransaction (solo firmar): el envío a Devnet lo hace la página.
  return useWallets().filter((w) => w.chains.includes(CHAIN) && w.features.includes('solana:signTransaction'));
}

export function WalletPay({ solanaPayUrl, disabled }: { solanaPayUrl: string; disabled?: boolean }) {
  const wallets = useDevnetWallets();
  const [account, setAccount] = useState<UiWalletAccount | null>(null);

  if (wallets.length === 0) {
    // En el celular, las wallets solo están disponibles dentro de su propio navegador.
    // Este enlace abre la misma página dentro de Phantom, donde el botón sí aparece.
    const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile && typeof window !== 'undefined') {
      const phantomBrowse = `https://phantom.app/ul/browse/${encodeURIComponent(window.location.href)}?ref=${encodeURIComponent(window.location.origin)}`;
      return (
        <div className="space-y-2 text-center">
          <a
            href={phantomBrowse}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-700"
          >
            <Wallet className="size-4" aria-hidden /> Abrir la tienda en Phantom
          </a>
          <p className="text-xs text-zinc-500">
            Se abre dentro de la app de Phantom. Ahí vuelve a agregar el producto y toca &quot;Pagar con mi wallet&quot;.
          </p>
        </div>
      );
    }
    return (
      <p className="text-center text-xs text-zinc-500">
        Para pagar desde este navegador, instala la extensión de una wallet como Phantom o Solflare.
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

/** Espera a que la transacción quede confirmada en Devnet; lanza si falló o no aparece. */
async function waitForConfirmation(rpc: ReturnType<typeof createSolanaRpc>, signature: Signature) {
  const deadline = Date.now() + CONFIRM_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const { value } = await rpc.getSignatureStatuses([signature]).send();
    const status = value[0];
    if (status?.err) throw new Error(`La red rechazó el pago: ${JSON.stringify(status.err)}`);
    if (status?.confirmationStatus === 'confirmed' || status?.confirmationStatus === 'finalized') return;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error('NOT_LANDED');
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
  // La wallet solo FIRMA; la página envía la transacción a Devnet. Así el pago
  // no depende de la red que tenga seleccionada la wallet (en el celular,
  // Phantom envía por su propia red y el pago podía no llegar a Devnet).
  const signer = useWalletAccountTransactionSigner(account, CHAIN);
  const [state, setState] = useState<'idle' | 'signing' | 'sending' | 'confirmed'>('idle');
  const [signature, setSignature] = useState<Signature | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function pay() {
    setError(null);
    setSignature(null);
    setState('signing');
    const rpc = createSolanaRpc(getRpcUrl());
    try {
      const message = await buildPaymentMessage(rpc, signer, solanaPayUrl);
      const signed = await signTransactionMessageWithSigners(message);
      const sig = getSignatureFromTransaction(signed);
      setSignature(sig);
      setState('sending');
      await rpc
        .sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: 'base64', preflightCommitment: 'confirmed' })
        .send();
      await waitForConfirmation(rpc, sig);
      // La orden la confirma /api/verify (polling del modal) en los próximos segundos.
      setState('confirmed');
    } catch (e) {
      console.error('[wallet-pay]', e);
      setError(
        e instanceof Error && e.message === 'NOT_LANDED'
          ? 'El pago no apareció en Devnet después de un minuto. Puedes intentarlo de nuevo: no se cobró dos veces si no llegó.'
          : e instanceof Error && e.message.startsWith('La red rechazó')
            ? e.message
            : friendlyError(e),
      );
      setState('idle');
    }
  }

  const short = `${account.address.slice(0, 4)}…${account.address.slice(-4)}`;
  const explorerLink = signature && (
    <a href={explorerTxUrl(signature)} target="_blank" rel="noopener noreferrer" className="underline">
      ver en Explorer
    </a>
  );

  if (state === 'confirmed') {
    return (
      <p className="flex items-center justify-center gap-2 text-sm text-emerald-700 dark:text-emerald-400" aria-live="polite">
        <CircleCheck className="size-4" aria-hidden />
        <span>Pago registrado en Solana ({explorerLink}). Confirmando tu pedido…</span>
      </p>
    );
  }

  return (
    <div className="space-y-2 text-center">
      <button
        type="button"
        onClick={pay}
        disabled={disabled || state !== 'idle'}
        className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-violet-700 disabled:opacity-50"
      >
        {state !== 'idle' ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <Wallet className="size-4" aria-hidden />}
        {state === 'signing'
          ? 'Aprueba el pago en tu wallet…'
          : state === 'sending'
            ? 'Enviando el pago a Solana…'
            : 'Pagar con mi wallet'}
      </button>
      {state === 'sending' && signature && <p className="text-xs text-zinc-500">Transacción enviada · {explorerLink}</p>}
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
