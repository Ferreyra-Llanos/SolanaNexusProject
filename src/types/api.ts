/** Contratos de las APIs públicas, compartidos entre servidor y cliente. */

export interface CheckoutRequest {
  storeId: string;
  items: { productId: string; quantity: number }[];
}

export interface CheckoutResponse {
  orderId: string;
  orderHash: string;
  referenceKey: string;
  totalUsdc: string;
  currency: 'USDC' | 'SOL';
  solanaPayUrl: string;
  expiresAt: string;
}

export type VerifyResponse =
  | {
      status: 'PENDING';
      orderId: string;
      orderHash: string;
      /**
       * Se detectó una transferencia del monto exacto a la tienda, posterior a la
       * orden, pero sin sus datos (memo y reference): no confirma la orden.
       */
      unlinkedPayment?: { explorerUrl: string };
    }
  | { status: 'FAILED'; orderId: string; orderHash: string }
  | {
      status: 'PAID';
      orderId: string;
      orderHash: string;
      signature: string;
      explorerUrl: string;
      paidAt: string | null;
    };

export interface ApiErrorBody {
  error: { code: string; message: string };
}
