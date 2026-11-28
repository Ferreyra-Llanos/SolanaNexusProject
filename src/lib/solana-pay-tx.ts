/**
 * Arma la transacción de un pago Solana Pay a partir de la URL del QR, igual
 * que lo haría una wallet al escanearla: Memo (order_hash) y luego la
 * transferencia (SOL o USDC) con la `reference` como cuenta de solo lectura.
 *
 * La usan el botón "Pagar con mi wallet" (firma la wallet del navegador) y
 * las pruebas (firma una billetera de prueba). Al salir de la misma URL que el
 * QR, /api/verify la valida exactamente igual que un pago escaneado.
 */
import { createTransfer, parseURL } from '@solana/pay';
import {
  appendTransactionMessageInstructions,
  createTransactionMessage,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  type GetAccountInfoApi,
  type GetLatestBlockhashApi,
  type GetMultipleAccountsApi,
  type Rpc,
  type TransactionSigner,
} from '@solana/kit';

export type PaymentRpc = Rpc<GetAccountInfoApi & GetMultipleAccountsApi & GetLatestBlockhashApi>;

export async function buildPaymentMessage(rpc: PaymentRpc, payer: TransactionSigner, solanaPayUrl: string) {
  const fields = parseURL(solanaPayUrl);
  if (!('recipient' in fields) || fields.amount === undefined) {
    throw new Error('La URL no es un pago Solana Pay con monto');
  }

  const instructions = await createTransfer(rpc, payer, {
    recipient: fields.recipient,
    amount: fields.amount,
    splToken: fields.splToken,
    reference: fields.reference,
    memo: fields.memo,
  });

  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();
  return pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
}
