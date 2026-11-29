import { CircleCheck, Clock, ExternalLink, Store } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { z } from 'zod';

import { formatBusinessDateTime } from '@/lib/business-time';
import { createSolanaPayUrl, explorerTxUrl, formatUsdc, fromMicroUnits, getPaymentCurrency, toMicroUnits } from '@/lib/solana';
import { expireStalePendingOrders } from '@/lib/order-expiry';
import { createAdminClient } from '@/lib/supabase/admin';

import { OrderActions } from './order-actions';
import { OrderVerify } from './order-verify';
import { PendingOrderPayment } from './pending-order-payment';
import { BrandHeader } from '../../brand-header';

/**
 * Comprobante público del pedido: /pedido/<id>.
 * El id (UUID aleatorio) funciona como enlace privado: solo quien lo tiene puede
 * ver el pedido, como un ticket. No se muestra el cliente anónimo (customer_ref)
 * y la página no se indexa en buscadores.
 */
export const metadata: Metadata = {
  title: 'Comprobante de pedido · VERTICE',
  robots: { index: false, follow: false },
};

export default function OrderPage(props: PageProps<'/pedido/[id]'>) {
  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 print:bg-white dark:bg-zinc-950 dark:text-zinc-100">
      <div className="print:hidden"><BrandHeader /></div>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-8">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />}>
          <OrderContent params={props.params} />
        </Suspense>
      </main>
    </div>
  );
}

async function OrderContent({ params }: { params: PageProps<'/pedido/[id]'>['params'] }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  await expireStalePendingOrders(id);

  // Service role: el comprador no tiene sesión. Se eligen las columnas a mano
  // para no exponer customer_ref ni datos internos.
  const { data: order, error } = await createAdminClient()
    .from('orders')
    .select(
      'id, store_id, items, total_usdc, status, reference_key, recipient_address, order_hash, tx_signature, expires_at, created_at, paid_at, stores(name, slug)',
    )
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!order) notFound();

  const currency = getPaymentCurrency();
  const store = order.stores;
  const total = fromMicroUnits(toMicroUnits(order.total_usdc));
  const paid = order.status === 'PAID' && order.tx_signature;
  const date = new Date(order.paid_at ?? order.created_at);

  return (
    <>
      <section className="rounded-xl border border-zinc-200 bg-white p-6 print:border-0 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-zinc-500">Comprobante de pedido</p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-semibold">
              <Store className="size-5 text-violet-600" aria-hidden />
              {store?.name ?? 'Tienda'}
            </h1>
            <p className="mt-1 text-sm text-zinc-500">
              {formatBusinessDateTime(date, 'long')}
            </p>
          </div>
          {paid ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              <CircleCheck className="size-4" aria-hidden /> Pagado
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-sm font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              <Clock className="size-4" aria-hidden /> {order.status === 'FAILED' ? 'No completado' : 'Pago pendiente'}
            </span>
          )}
        </div>

        <table className="mt-6 w-full text-left text-sm">
          <thead className="text-xs text-zinc-500">
            <tr>
              <th className="py-1.5 font-medium">Producto</th>
              <th className="py-1.5 text-right font-medium">Cantidad</th>
              <th className="py-1.5 text-right font-medium">Precio</th>
              <th className="py-1.5 text-right font-medium">Subtotal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 tabular-nums dark:divide-zinc-800">
            {order.items.map((item) => (
              <tr key={item.product_id}>
                <td className="py-2">{item.name}</td>
                <td className="py-2 text-right">{item.quantity}</td>
                <td className="py-2 text-right">{formatUsdc(item.unit_price_usdc)}</td>
                <td className="py-2 text-right">
                  {formatUsdc(fromMicroUnits(toMicroUnits(item.unit_price_usdc) * BigInt(item.quantity)))}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-zinc-300 font-semibold dark:border-zinc-700">
              <td className="pt-3" colSpan={3}>
                Total
              </td>
              <td className="pt-3 text-right tabular-nums">
                {formatUsdc(total)} {currency}
              </td>
            </tr>
          </tfoot>
        </table>

        <dl className="mt-6 space-y-3 text-sm">
          <div>
            <dt className="text-zinc-500">Número de pedido</dt>
            <dd className="font-mono break-all">{order.id}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">Hash de integridad (SHA-256)</dt>
            <dd className="font-mono text-xs break-all">{order.order_hash}</dd>
          </div>
          {paid && (
            <div>
              <dt className="text-zinc-500">Transacción en Solana (Devnet)</dt>
              <dd className="font-mono text-xs break-all">
                {order.tx_signature}{' '}
                <a
                  href={explorerTxUrl(order.tx_signature!)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-sans text-violet-600 hover:underline print:hidden"
                >
                  ver en Explorer <ExternalLink className="size-3.5" aria-hidden />
                </a>
              </dd>
            </div>
          )}
        </dl>

        {!paid && store && (
          <>
            <p className="mt-6 text-sm text-zinc-600 dark:text-zinc-400 print:hidden">
              Este pedido todavía no tiene un pago confirmado.{' '}
              <Link href={`/tienda/${store.slug}`} className="text-violet-600 hover:underline">
                Volver a {store.name}
              </Link>
            </p>
            <PendingOrderPayment
              storeName={store.name}
              expiresAt={order.expires_at ?? new Date(new Date(order.created_at).getTime() + 30 * 60 * 1000).toISOString()}
              checkout={{
                orderId: order.id,
                orderHash: order.order_hash,
                referenceKey: order.reference_key,
                totalUsdc: total,
                currency,
                solanaPayUrl: createSolanaPayUrl({
                  recipient: order.recipient_address,
                  amount: total,
                  reference: order.reference_key,
                  memo: order.order_hash,
                  label: store.name,
                  message: `Orden ${order.id.slice(0, 8)}`,
                }),
                expiresAt: order.expires_at ?? new Date(new Date(order.created_at).getTime() + 30 * 60 * 1000).toISOString(),
              }}
            />
          </>
        )}

        <div className="mt-6">
          <OrderActions
            order={{
              orderId: order.id,
              storeName: store?.name ?? 'Tienda',
              storeSlug: store?.slug ?? '',
              totalUsdc: total,
              currency,
              createdAt: order.created_at,
            }}
          />
        </div>
      </section>

      {paid && (
        <OrderVerify
          order={{
            storeId: order.store_id,
            referenceKey: order.reference_key,
            recipientAddress: order.recipient_address,
            totalUsdc: total,
            items: order.items,
            orderHash: order.order_hash,
            txSignature: order.tx_signature!,
          }}
        />
      )}

      <p className="text-xs text-zinc-500">
        Guarda este enlace: es tu comprobante. Cualquier persona que lo tenga puede ver este pedido, así que compártelo
        solo con quien necesites (por ejemplo, la tienda ante un reclamo). La transacción en Solana es pública, como
        toda transacción en la blockchain.
      </p>
    </>
  );
}
