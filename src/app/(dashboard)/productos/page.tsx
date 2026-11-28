import type { Metadata } from 'next';
import { Suspense } from 'react';

import { requireStore } from '@/lib/auth';
import { getPaymentCurrency } from '@/lib/solana';

import { ProductManager } from './product-manager';
import { WalletForm } from './wallet-form';

export const metadata: Metadata = { title: 'Productos · EMPRENDECHAIN' };

export default function ProductosPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Productos</h1>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-xl bg-zinc-200 dark:bg-zinc-800" />}>
        <ProductosContent />
      </Suspense>
    </div>
  );
}

async function ProductosContent() {
  const { supabase, store } = await requireStore();
  const { data: products, error } = await supabase
    .from('products')
    .select('*')
    .eq('store_id', store.id)
    .order('created_at', { ascending: false });
  if (error) throw error;

  return (
    <>
      <WalletForm currentWallet={store.wallet_address} />
      <ProductManager products={products} currency={getPaymentCurrency()} />
    </>
  );
}
