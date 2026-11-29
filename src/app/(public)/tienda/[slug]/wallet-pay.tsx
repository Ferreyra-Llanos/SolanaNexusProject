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
import type { UiWalletAccount } from '@wallet-standard/react';
import { CircleCheck, LoaderCircle, Wallet } from 'lucide-react';
import { useState } from 'react';

import { explorerTxUrl, getRpcUrl } from '@/lib/solana';
import { buildPaymentMessage } from '@/lib/solana-pay-tx';

import { DEVNET_CHAIN as CHAIN, WalletPicker } from '../../wallet-picker';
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

  // Errores de la simulación previa al envío (preflight) del RPC.
  const detail = errorDetail(error);
  if (/no record of a prior credit|AccountNotFound/i.test(detail)) {
    return 'Tu wallet no tiene SOL en Devnet para pagar la comisión. Cárgalo gratis en faucet.solana.com.';
  }
  if (/insufficient (lamports|funds)/i.test(detail)) {
    return 'Tu wallet no tiene saldo suficiente en Devnet para este pago y su comisión.';
  }
  if (/blockhash not found|BlockhashNotFound/i.test(detail)) {
    return 'La transacción venció antes de enviarse. Toca "Pagar con mi wallet" de nuevo.';
  }
  const short = detail.length > 160 ? `${detail.slice(0, 160)}…` : detail;
  return `La wallet no pudo enviar el pago. Revisa que esté en la red Devnet e intenta de nuevo.${short ? ` (Detalle: ${short})` : ''}`;
}

/** Junta el mensaje, la causa y los logs de simulación de un error del RPC o de la wallet. */
function errorDetail(error: unknown): string {
  const parts: string[] = [];
  let current: unknown = error;
  for (let depth = 0; current && depth < 4; depth++) {
    if (current instanceof Error) parts.push(current.message);
    else parts.push(String(current));
    const ctx = (current as { context?: { logs?: unknown; __code?: unknown } }).context;
    if (ctx && Array.isArray(ctx.logs)) parts.push(ctx.logs.join(' | '));
    current = (current as { cause?: unknown }).cause;
  }
  return parts.filter(Boolean).join(' — ');
}

export function WalletPay({ solanaPayUrl, disabled }: { solanaPayUrl: string; disabled?: boolean }) {
  const [account, setAccount] = useState<UiWalletAccount | null>(null);

  if (account) {
    return <PayWithAccount account={account} solanaPayUrl={solanaPayUrl} disabled={disabled} onReset={() => setAccount(null)} />;
  }

  // Se usa solana:signTransaction (solo firmar): el envío a Devnet lo hace la página.
  return (
    <WalletPicker
      feature="solana:signTransaction"
      prompt="Paga desde este navegador:"
      mobileHint={'Se abre dentro de la app de Phantom. Ahí vuelve a agregar el producto y toca "Pagar con mi wallet".'}
      onConnected={setAccount}
    />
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
