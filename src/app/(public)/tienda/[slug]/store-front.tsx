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
  Trash,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';

import { LanguageSwitcher, useLocale, useT } from '@/lib/i18n/client';
import { localizeApiError } from '@/lib/i18n/messages';
import { saveOrder } from '@/lib/my-orders';
import { formatUsdc, fromMicroUnits, toMicroUnits } from '@/lib/solana';
import type { ApiErrorBody, CheckoutRequest, CheckoutResponse } from '@/types/api';
import type { Product } from '@/types/database';

import { PaymentModal } from './payment-modal';

type CatalogProduct = Pick<Product, 'id' | 'name' | 'description' | 'price_usdc' | 'stock' | 'image_url'>;

interface StoreFrontProps {
  store: { id: string; name: string; slug: string; coverImageUrl: string | null; acceptsPayments: boolean };
  products: CatalogProduct[];
  currency: 'USDC' | 'SOL';
}

export function StoreFront({ store, products, currency }: StoreFrontProps) {
  const router = useRouter();
  const t = useT();
  const locale = useLocale();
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
        setCheckoutError('error' in data ? localizeApiError(locale, data.error) : t('store.checkoutFailed'));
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
      setCheckoutError(t('common.connectionError'));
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
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#24105b]/95 text-white shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <Link
              href="/tiendas"
              aria-label={t('store.backToStores')}
              className="rounded-lg p-1 text-white/75 hover:bg-white/10 hover:text-white"
            >
              <ArrowLeft className="size-5" />
            </Link>
            <Link href="/tiendas" className="shrink-0 text-xl font-black tracking-tight text-[#ff9a2f]">VERTICE</Link>
            <span className="text-white/35">/</span>
            <h1 className="truncate text-base font-semibold sm:text-lg">{store.name}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/mis-pedidos"
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-sm text-white/80 hover:bg-white/10 hover:text-white"
          >
            <ReceiptText className="size-4" aria-hidden />
            <span className="hidden sm:inline">{t('nav.myOrders')}</span>
          </Link>
          <LanguageSwitcher />
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className="relative inline-flex items-center gap-2 rounded-full bg-[#ff9a2f] px-4 py-2 text-sm font-bold text-[#24105b] hover:bg-[#ffb45e]"
          >
            <ShoppingCart className="size-4" aria-hidden />
            <span>{t('store.cart')}</span>
            {itemCount > 0 && (
              <span className="rounded-full bg-[#24105b] px-2 text-xs font-semibold text-white">{itemCount}</span>
            )}
          </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <section className="relative mb-7 overflow-hidden rounded-[1.8rem] bg-[linear-gradient(135deg,#ffad57,#ffe4c7_58%,#fffdfb)] px-6 py-8 sm:px-10 sm:py-10">
          {store.coverImageUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- imagen pública de portada de Supabase Storage
            <img src={store.coverImageUrl} alt="" className="absolute inset-0 z-0 size-full object-cover" />
          )}
          {store.coverImageUrl && <div className="absolute inset-0 z-10 bg-gradient-to-r from-[#24105b]/85 via-[#24105b]/55 to-transparent" />}
          <div className={`relative z-20 max-w-2xl ${store.coverImageUrl ? 'text-white' : 'text-[#24105b]'}`}>
            <p className={`text-xs font-bold uppercase tracking-[0.18em] ${store.coverImageUrl ? 'text-[#ffd39e]' : 'text-[#f36f0b]'}`}>{t('store.community')}</p>
            <h2 className="mt-2 text-3xl font-black tracking-tight sm:text-5xl">{store.name}</h2>
            <p className={`mt-3 flex items-center gap-2 text-sm ${store.coverImageUrl ? 'text-white/85' : 'text-[#44375d]'}`}>
              <ShieldCheck className="size-4 text-[#ff9a2f]" aria-hidden />
              {t('store.paymentsIn', { currency })}
            </p>
          </div>
        </section>

        {!store.acceptsPayments && (
          <div className="mb-6 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200">
            {t('store.noWallet')}
          </div>
        )}

        {products.length === 0 ? (
          <p className="py-20 text-center text-zinc-500">{t('store.noProducts')}</p>
        ) : (
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {products.map((product) => {
              const inCart = cart[product.id] ?? 0;
              const soldOut = product.stock <= 0;
              return (
                <li
                  key={product.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-[#24105b]/10 bg-white text-[#211541] shadow-sm transition hover:-translate-y-1 hover:border-[#f36f0b]/35 hover:shadow-xl hover:shadow-[#24105b]/10"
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
                    <h2 className="text-lg font-bold leading-snug">{product.name}</h2>
                    {product.description && (
                      <p className="line-clamp-3 text-sm text-zinc-600 dark:text-zinc-400">{product.description}</p>
                    )}
                    <div className="mt-auto flex items-end justify-between pt-2">
                      <div>
                        <p className="text-lg font-bold text-[#24105b]">
                          {formatUsdc(product.price_usdc)} <span className="text-sm font-normal">{currency}</span>
                        </p>
                        <p className={`text-xs ${soldOut ? 'text-red-600' : 'text-zinc-500'}`}>
                          {soldOut
                            ? t('store.soldOut')
                            : t(product.stock === 1 ? 'store.available.one' : 'store.available.other', { count: product.stock })}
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
                          className="inline-flex items-center gap-1 rounded-full bg-[#24105b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#392078] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Plus className="size-4" aria-hidden /> {t('store.add')}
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
            aria-label={t('store.cart')}
            onClick={(e) => e.stopPropagation()}
            className="flex h-full w-full max-w-md flex-col bg-white shadow-xl dark:bg-zinc-900"
          >
            <div className="flex items-center justify-between border-b border-zinc-200 p-4 dark:border-zinc-800">
              <h2 className="text-lg font-semibold">{t('store.yourCart')}</h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label={t('store.closeCart')}
                className="rounded-full p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="size-5" />
              </button>
            </div>

            {lines.length === 0 ? (
              <p className="flex-1 p-8 text-center text-zinc-500">{t('store.emptyCart')}</p>
            ) : (
              <ul className="flex-1 divide-y divide-zinc-200 overflow-y-auto dark:divide-zinc-800">
                {lines.map(({ product, quantity }) => (
                  <li key={product.id} className="flex items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{product.name}</p>
                      <p className="text-sm text-zinc-500">
                        {formatUsdc(product.price_usdc)} {currency} {t('store.each')}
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
                      aria-label={t('store.remove', { name: product.name })}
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
                {t('store.payWithSolanaPay')}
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
  const t = useT();
  return (
    <div className="inline-flex items-center rounded-lg border border-zinc-300 dark:border-zinc-700">
      <button
        type="button"
        onClick={() => onChange(quantity - 1)}
        aria-label={t('store.removeOne', { name: label })}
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
        aria-label={t('store.addOne', { name: label })}
        className="p-2 hover:bg-zinc-100 disabled:opacity-30 dark:hover:bg-zinc-800"
      >
        <Plus className="size-3.5" />
      </button>
    </div>
  );
}
