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
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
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

/**
 * Solana Pay "transaction request": arma en el servidor la misma transacción
 * (Memo + transferencia con la reference) para la cuenta que escaneó el QR y
 * la devuelve sin firmar, en base64. La wallet solo firma y envía, así que no
 * puede omitir el memo ni la reference (lo que sí pasaba con el QR de
 * "transfer request", donde la wallet arma la transacción).
 */
export async function buildTransactionRequest(rpc: PaymentRpc, account: string, solanaPayUrl: string): Promise<string> {
  const payer = createNoopSigner(address(account));
  const message = await buildPaymentMessage(rpc, payer, solanaPayUrl);
  return getBase64EncodedWireTransaction(compileTransaction(message));
}
