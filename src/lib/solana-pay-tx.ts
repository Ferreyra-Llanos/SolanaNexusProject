/**
 * Arma la transacción de un pago Solana Pay a partir de la URL del QR, igual
 * que lo haría una wallet al escanearla: Memo (order_hash) y luego la
 * transferencia (SOL o USDC) con la `reference` como cuenta de solo lectura.
 *
 * La usan el botón "Pagar con mi wallet" (firma la wallet del navegador) y
 * las pruebas (firma una billetera de prueba). Al salir de la misma URL que el
 * QR, /api/verify la valida exactamente igual que un pago escaneado.
 */
import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from '@solana-program/token';
import { CreateTransferError, createTransfer, parseURL } from '@solana/pay';
import {
  appendTransactionMessageInstructions,
  createTransactionMessage,
  isSolanaError,
  pipe,
  SOLANA_ERROR__ACCOUNTS__ACCOUNT_NOT_FOUND,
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

  let instructions;
  try {
    instructions = await createTransfer(rpc, payer, {
      recipient: fields.recipient,
      amount: fields.amount,
      splToken: fields.splToken,
      reference: fields.reference,
      memo: fields.memo,
    });
  } catch (error) {
    // @solana/pay lee las cuentas de token con fetchToken, que lanza "cuenta no
    // encontrada" antes de llegar a sus propios errores "sender/recipient not
    // initialized". Pasa cuando una wallet nunca tuvo ese token (p. ej. USDC).
    if (fields.splToken && isSolanaError(error, SOLANA_ERROR__ACCOUNTS__ACCOUNT_NOT_FOUND)) {
      const [recipientAta] = await findAssociatedTokenPda({
        owner: fields.recipient,
        mint: fields.splToken,
        tokenProgram: TOKEN_PROGRAM_ADDRESS,
      });
      throw new CreateTransferError(
        error.context.address === recipientAta ? 'recipient not initialized' : 'sender not initialized',
      );
    }
    throw error;
  }

  const { value: blockhash } = await rpc.getLatestBlockhash({ commitment: 'confirmed' }).send();
  return pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(blockhash, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
}
