import { z } from 'zod';

import { ApiError, handleApiError, parseJsonBody } from '@/lib/api';
import {
  createSolanaPayUrl,
  fromMicroUnits,
  generateOrderHash,
  generateReference,
  getPaymentCurrency,
  isValidSolanaAddress,
  toMicroUnits,
} from '@/lib/solana';
import { createAdminClient } from '@/lib/supabase/admin';
import type { CheckoutRequest, CheckoutResponse } from '@/types/api';
import type { OrderItem } from '@/types/database';

const MAX_QUANTITY_PER_ITEM = 100;

const checkoutSchema = z.object({
  storeId: z.uuid(),
  items: z
    .array(
      z.object({
        productId: z.uuid(),
        quantity: z.int().min(1).max(MAX_QUANTITY_PER_ITEM),
      }),
    )
    .min(1)
    .max(50),
}) satisfies z.ZodType<CheckoutRequest>;


/**
 * POST /api/checkout
 * Crea una orden PENDING. El total se calcula en el servidor con los precios de
 * la base de datos; el cliente solo envía productId + quantity.
 */
export async function POST(request: Request) {
  try {
    const { storeId, items } = await parseJsonBody(request, checkoutSchema);
    const supabase = createAdminClient();

    // Unificar líneas repetidas del mismo producto.
    const quantities = new Map<string, number>();
    for (const { productId, quantity } of items) {
      quantities.set(productId, (quantities.get(productId) ?? 0) + quantity);
    }

    const { data: store, error: storeError } = await supabase
      .from('stores')
      .select('id, name, wallet_address')
      .eq('id', storeId)
      .maybeSingle();
    if (storeError) throw storeError;
    if (!store) throw new ApiError(404, 'STORE_NOT_FOUND', 'La tienda no existe');
    if (!store.wallet_address || !isValidSolanaAddress(store.wallet_address)) {
      throw new ApiError(409, 'STORE_WALLET_MISSING', 'La tienda aún no configuró su billetera Solana');
    }

    const { data: products, error: productsError } = await supabase
      .from('products')
      .select('id, name, price_usdc, stock')
      .eq('store_id', storeId)
      .in('id', [...quantities.keys()]);
    if (productsError) throw productsError;

    const byId = new Map(products.map((p) => [p.id, p]));
    const orderItems: OrderItem[] = [];
    let totalMicro = 0n;

    for (const [productId, quantity] of quantities) {
      const product = byId.get(productId);
      if (!product) {
        throw new ApiError(404, 'PRODUCT_NOT_FOUND', `El producto ${productId} no existe en esta tienda`);
      }
      if (quantity > MAX_QUANTITY_PER_ITEM) {
        throw new ApiError(400, 'QUANTITY_TOO_LARGE', `Máximo ${MAX_QUANTITY_PER_ITEM} unidades de "${product.name}"`);
      }
      if (product.stock < quantity) {
        throw new ApiError(409, 'OUT_OF_STOCK', `Stock insuficiente de "${product.name}" (disponible: ${product.stock})`);
      }
      const unitMicro = toMicroUnits(product.price_usdc);
      totalMicro += unitMicro * BigInt(quantity);
      orderItems.push({
        product_id: product.id,
        name: product.name,
        unit_price_usdc: fromMicroUnits(unitMicro),
        quantity,
      });
    }

    const orderId = crypto.randomUUID();
    const referenceKey = generateReference();
    const totalUsdc = fromMicroUnits(totalMicro);
    const recipientAddress = store.wallet_address;

    const orderHash = await generateOrderHash({
      storeId,
      referenceKey,
      recipientAddress,
      totalUsdc,
      items: orderItems,
    });

    const { error: insertError } = await supabase.from('orders').insert({
      id: orderId,
      store_id: storeId,
      items: orderItems,
      total_usdc: Number(totalUsdc),
      status: 'PENDING',
      reference_key: referenceKey,
      recipient_address: recipientAddress,
      order_hash: orderHash,
    });
    if (insertError) throw insertError;

    const solanaPayUrl = createSolanaPayUrl({
      recipient: recipientAddress,
      amount: totalUsdc,
      reference: referenceKey,
      memo: orderHash,
      label: store.name,
      message: `Orden ${orderId.slice(0, 8)}`,
    });

    const body: CheckoutResponse = {
      orderId,
      orderHash,
      referenceKey,
      totalUsdc,
      currency: getPaymentCurrency(),
      solanaPayUrl,
    };
    return Response.json(body, { status: 201 });
  } catch (error) {
    return handleApiError(error, 'checkout');
  }
}
