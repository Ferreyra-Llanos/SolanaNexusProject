/**
 * npm run db:backfill-customers            (completa)
 * npm run db:backfill-customers -- --dry-run   (solo muestra qué haría)
 *
 * Completa orders.customer_ref en las ventas pagadas ANTES del Nivel 2:
 * lee cada transacción por su firma en Solana, obtiene quién pagó y guarda la
 * huella anónima (nunca la wallet). Se puede ejecutar varias veces: solo toca
 * ventas que todavía no tienen cliente.
 *
 * Requisitos: schema.sql v4 aplicado (npm run db:check) y CUSTOMER_REF_SECRET en .env.local.
 * No imprime wallets ni claves.
 */
import { existsSync } from 'node:fs';

import { isSignature } from '@solana/kit';

import { computeCustomerRef, isCustomerRefConfigured } from '@/lib/customer-ref';
import { getRpc } from '@/lib/solana';
import { fetchTransferAuthority } from '@/lib/solana-payer';
import { createAdminClient } from '@/lib/supabase/admin';

const ENV_FILE = '.env.local';
const BATCH = 200;
const DELAY_MS = 250; // no saturar el RPC público de Devnet

if (!existsSync(ENV_FILE)) {
  console.error(`No existe ${ENV_FILE}.`);
  process.exit(1);
}
process.loadEnvFile(ENV_FILE);

const dryRun = process.argv.includes('--dry-run');
if (!isCustomerRefConfigured()) {
  console.error('Falta CUSTOMER_REF_SECRET (mínimo 32 caracteres) en .env.local. Ver .env.example.');
  process.exit(1);
}

const supabase = createAdminClient();
const rpc = getRpc();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Reintenta ante límites del RPC (HTTP 429) u otros errores de red. */
async function withRetry<T>(fn: () => Promise<T>, attempts = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (error) {
      if (i >= attempts) throw error;
      await sleep(1000 * 2 ** i);
    }
  }
}

const stats = { completed: 0, invalidSignature: 0, noPayer: 0, errors: 0 };
let lastId = '00000000-0000-0000-0000-000000000000';

console.log(dryRun ? 'Modo prueba (--dry-run): no se guarda nada.\n' : 'Completando clientes de ventas anteriores…\n');

for (;;) {
  const { data: orders, error } = await supabase
    .from('orders')
    .select('id, store_id, tx_signature')
    .eq('status', 'PAID')
    .is('customer_ref', null)
    .not('tx_signature', 'is', null)
    .gt('id', lastId)
    .order('id', { ascending: true })
    .limit(BATCH);
  if (error) {
    console.error('No se pudieron leer las órdenes:', error.message, '\n¿Aplicaste schema.sql v4? Ejecuta npm run db:check.');
    process.exit(1);
  }
  if (orders.length === 0) break;

  for (const order of orders) {
    lastId = order.id;
    const label = `orden ${order.id.slice(0, 8)}`;
    const signature = order.tx_signature ?? '';

    if (!isSignature(signature)) {
      stats.invalidSignature += 1; // p. ej. una venta simulada a mano
      console.log(`  - ${label}: firma inválida, se omite`);
      continue;
    }

    try {
      const payer = await withRetry(() => fetchTransferAuthority(rpc, signature));
      if (!payer) {
        stats.noPayer += 1;
        console.log(`  - ${label}: transacción no encontrada o sin pagador reconocible, se omite`);
        continue;
      }
      const customerRef = await computeCustomerRef(order.store_id, payer);
      if (!customerRef) throw new Error('No se pudo calcular el cliente');

      if (!dryRun) {
        const { error: updateError } = await supabase
          .from('orders')
          .update({ customer_ref: customerRef })
          .eq('id', order.id)
          .is('customer_ref', null);
        if (updateError) throw updateError;
      }
      stats.completed += 1;
      console.log(`  ✓ ${label}`);
    } catch (e) {
      stats.errors += 1;
      console.log(`  ✗ ${label}: ${(e as Error).message}`);
    }
    await sleep(DELAY_MS);
  }
}

console.log(
  `\n${dryRun ? 'Se completarían' : 'Completadas'}: ${stats.completed} · ` +
    `firma inválida: ${stats.invalidSignature} · sin pagador: ${stats.noPayer} · errores: ${stats.errors}`,
);
if (stats.errors > 0) console.log('Las que dieron error se pueden reintentar ejecutando el script de nuevo.');
