'use client';

import {
  ArrowLeft,
  ImageOff,
  LoaderCircle,
  Minus,
  Plus,
  ReceiptText,
  ShieldCheck,
  ShoppingCart,
  Store,
  Trash,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { saveOrder } from '@/lib/my-orders';
import { formatUsdc, fromMicroUnits, toMicroUnits } from '@/lib/solana';
import type { ApiErrorBody, CheckoutRequest, CheckoutResponse } from '@/types/api';
import type { Product } from '@/types/database';

import { PaymentModal } from './payment-modal';

type CatalogProduct = Pick<Product, 'id' | 'name' | 'description' | 'price_usdc' | 'stock' | 'image_url'>;

interface StoreFrontProps {
  store: { id: string; name: string; slug: string; acceptsPayments: boolean };
  products: CatalogProduct[];
  currency: 'USDC' | 'SOL';
}

export function StoreFront({ store, products, currency }: StoreFrontProps) {
  const router = useRouter();
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<CheckoutResponse | null>(null);

  const productsById = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const lines = Object.entries(cart)
    .map(([id, quantity]) => ({ product: productsById.get(id), quantity }))
    .filter((l): l is { product: CatalogProduct; quantity: number } => Boolean(l.product) && l.quantity > 0);

  const itemCount = lines.reduce((n, l) => n + l.quantity, 0);
  // Total estimado para mostrar; el que vale es el que calcula /api/checkout.
  const totalMicro = lines.reduce((sum, l) => sum + toMicroUnits(l.product.price_usdc) * BigInt(l.quantity), 0n);

  function setQuantity(productId: string, quantity: number) {
    const product = productsById.get(productId);
    if (!product) return;
    const clamped = Math.max(0, Math.min(quantity, product.stock));
    setCart((prev) => {
      const next = { ...prev };
      if (clamped === 0) delete next[productId];
      else next[productId] = clamped;
      return next;
    });
  }

  async function startCheckout() {
    setCheckingOut(true);
    setCheckoutError(null);
    try {
      const body: CheckoutRequest = {
        storeId: store.id,
        items: lines.map((l) => ({ productId: l.product.id, quantity: l.quantity })),
      };
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as CheckoutResponse | ApiErrorBody;
      if (!res.ok || 'error' in data) {
        setCheckoutError('error' in data ? data.error.message : 'No se pudo iniciar el pago');
        return;
      }
      setCheckout(data);
      setCartOpen(false);
      // "Mis pedidos" en este dispositivo: se guarda al crear la orden, así el
      // comprador la encuentra aunque cierre el modal antes de la confirmación.
      saveOrder({
        orderId: data.orderId,
        storeName: store.name,
        storeSlug: store.slug,
        totalUsdc: data.totalUsdc,
        currency: data.currency,
        createdAt: new Date().toISOString(),
      });
    } catch {
      setCheckoutError('Error de conexión. Intenta de nuevo.');
    } finally {
      setCheckingOut(false);
    }
  }

  function handlePaid() {
    setCart({});
    router.refresh(); // vuelve a leer el stock actualizado
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-zinc-200 bg-white/90 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/tiendas"
              aria-label="Volver a todas las tiendas"
              className="rounded-lg p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <ArrowLeft className="size-5" />
            </Link>
            <Store className="size-6 shrink-0 text-violet-600" aria-hidden />
            <h1 className="truncate text-lg font-semibold">{store.name}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/mis-pedidos"
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
          >
            <ReceiptText className="size-4" aria-hidden />
            <span className="hidden sm:inline">Mis pedidos</span>
          </Link>
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="relative inline-flex items-center gap-2 rounded-full bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
          >
            <ShoppingCart className="size-4" aria-hidden />
            <span>Carrito</span>
            {itemCount > 0 && (
              <span className="rounded-full bg-white px-2 text-xs font-semibold text-violet-700">{itemCount}</span>
            )}
          </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <p className="mb-6 flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          <ShieldCheck className="size-4 text-emerald-600" aria-hidden />
          Pagos en {currency} con Solana Pay (Devnet). Cada venta queda registrada on-chain con un hash verificable.
        </p>

        {!store.acceptsPayments && (
          <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
            Esta tienda todavía no configuró su billetera, así que por ahora no acepta pagos.
          </div>
        )}

        {products.length === 0 ? (
          <p className="py-20 text-center text-zinc-500">Esta tienda aún no tiene productos.</p>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => {
              const inCart = cart[product.id] ?? 0;
              const soldOut = product.stock <= 0;
              return (
                <li
                  key={product.id}
                  className="flex flex-col overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
                >
                  <div className="flex aspect-[4/3] items-center justify-center bg-zinc-100 dark:bg-zinc-800">
                    {product.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element -- URLs externas arbitrarias del emprendedor
                      <img src={product.image_url} alt={product.name} className="size-full object-cover" loading="lazy" />
                    ) : (
                      <ImageOff className="size-8 text-zinc-400" aria-hidden />
                    )}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <h2 className="font-medium">{product.name}</h2>
                    {product.description && (
                      <p className="line-clamp-3 text-sm text-zinc-600 dark:text-zinc-400">{product.description}</p>
                    )}
                    <div className="mt-auto flex items-end justify-between pt-2">
                      <div>
                        <p className="text-lg font-semibold">
                          {formatUsdc(product.price_usdc)} <span className="text-sm font-normal">{currency}</span>
                        </p>
                        <p className={`text-xs ${soldOut ? 'text-red-600' : 'text-zinc-500'}`}>
                          {soldOut
                            ? 'Agotado'
                            : `${product.stock} ${product.stock === 1 ? 'disponible' : 'disponibles'}`}
                        </p>
                      </div>
                      {inCart > 0 ? (
                        <QuantityStepper
                          quantity={inCart}
                          max={product.stock}
                          onChange={(q) => setQuantity(product.id, q)}
                          label={product.name}
                        />
                      ) : (
                        <button
                          type="button"
                          disabled={soldOut || !store.acceptsPayments}
                          onClick={() => setQuantity(product.id, 1)}
                          className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
                        >
                          <Plus className="size-4" aria-hidden /> Agregar
                        </button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {cartOpen && (
        <div className="fixed inset-0 z-30 flex justify-end bg-black/40" onClick={() => setCartOpen(false)}>
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Carrito"
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col bg-white shadow-xl dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 p-4 dark:border-zinc-800">
              <h2 className="text-lg font-semibold">Tu carrito</h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Cerrar carrito"
                className="rounded-full p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="size-5" />
              </button>
            </div>

            {lines.length === 0 ? (
              <p className="flex-1 p-8 text-center text-zinc-500">El carrito está vacío.</p>
            ) : (
              <ul className="flex-1 divide-y divide-zinc-200 overflow-y-auto dark:divide-zinc-800">
                {lines.map(({ product, quantity }) => (
                  <li key={product.id} className="flex items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{product.name}</p>
                      <p className="text-sm text-zinc-500">
                        {formatUsdc(product.price_usdc)} {currency} c/u
                      </p>
                    </div>
                    <QuantityStepper
                      quantity={quantity}
                      max={product.stock}
                      onChange={(q) => setQuantity(product.id, q)}
                      label={product.name}
                    />
                    <button
                      type="button"
                      onClick={() => setQuantity(product.id, 0)}
                      aria-label={`Quitar ${product.name}`}
                      className="rounded p-1 text-zinc-400 hover:text-red-600"
                    >
                      <Trash className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-3 border-t border-zinc-200 p-4 dark:border-zinc-800">
              <div className="flex justify-between text-lg font-semibold">
                <span>Total</span>
                <span>
                  {formatUsdc(fromMicroUnits(totalMicro))} {currency}
                </span>
              </div>
              {checkoutError && (
                <p role="alert" className="text-sm text-red-600">
                  {checkoutError}
                </p>
              )}
              <button
                type="button"
                disabled={lines.length === 0 || checkingOut || !store.acceptsPayments}
                onClick={startCheckout}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-3 font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {checkingOut && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                Pagar con Solana Pay
              </button>
            </div>
          </aside>
        </div>
      )}

      {checkout && <PaymentModal checkout={checkout} onPaid={handlePaid} onClose={() => setCheckout(null)} />}
    </div>
  );
}

function QuantityStepper({
  quantity,
  max,
  onChange,
  label,
}: {
  quantity: number;
  max: number;
  onChange: (q: number) => void;
  label: string;
}) {
  return (
    <div className="inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700">
      <button
        type="button"
        onClick={() => onChange(quantity - 1)}
        aria-label={`Quitar una unidad de ${label}`}
        className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800"
      >
        <Minus className="size-3.5" />
      </button>
      <span className="min-w-8 text-center text-sm tabular-nums" aria-live="polite">
        {quantity}
      </span>
      <button
        type="button"
        onClick={() => onChange(quantity + 1)}
        disabled={quantity >= max}
        aria-label={`Agregar una unidad de ${label}`}
        className="p-2 hover:bg-zinc-100 disabled:opacity-30 dark:hover:bg-zinc-800"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}
