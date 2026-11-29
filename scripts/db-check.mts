/**
 * npm run db:check
 *
 * Revisa que TU Supabase (el de tu .env.local) esté al día con supabase/schema.sql
 * y que las variables necesarias estén configuradas. Cada persona del equipo
 * tiene su propia base, así que cada una lo ejecuta después de hacer `git pull`.
 *
 * No imprime claves ni datos: solo qué está bien y qué falta.
 */
import { existsSync } from 'node:fs';

import { createClient, type PostgrestError } from '@supabase/supabase-js';

const SCHEMA_VERSION = 9;
const ENV_FILE = '.env.local';

if (!existsSync(ENV_FILE)) {
  console.error(`No existe ${ENV_FILE}. Cópialo desde .env.example y complétalo.`);
  process.exit(1);
}
process.loadEnvFile(ENV_FILE);

let failures = 0;
const ok = (msg: string) => console.log(`  ✓ ${msg}`);
const fail = (msg: string, fix: string) => {
  failures += 1;
  console.log(`  ✗ ${msg}\n      → ${fix}`);
};
const warn = (msg: string, fix: string) => console.log(`  ! ${msg}\n      → ${fix}`);

const RUN_SCHEMA = `Ejecuta supabase/schema.sql completo en el SQL Editor de tu Supabase (versión ${SCHEMA_VERSION}).`;

// --- Variables de entorno -----------------------------------------------------
console.log('\nVariables de entorno (.env.local)');

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
const isPlaceholder = (v: string) => !v || /your-|_xxx$|^xxx/.test(v);

if (/^https:\/\/[a-z0-9]+\.supabase\.co\/?$/.test(url)) ok('NEXT_PUBLIC_SUPABASE_URL');
else fail('NEXT_PUBLIC_SUPABASE_URL vacía o con formato inesperado', 'Debe ser https://<proyecto>.supabase.co, sin /rest/v1 al final.');
if (!isPlaceholder(anonKey)) ok('NEXT_PUBLIC_SUPABASE_ANON_KEY');
else fail('NEXT_PUBLIC_SUPABASE_ANON_KEY vacía', 'Cópiala de Supabase → Project Settings → API Keys (publishable).');
if (!isPlaceholder(serviceKey)) ok('SUPABASE_SERVICE_ROLE_KEY');
else fail('SUPABASE_SERVICE_ROLE_KEY vacía', 'Cópiala de Supabase → Project Settings → API Keys (secret).');

const secret = process.env.CUSTOMER_REF_SECRET?.trim() ?? '';
if (secret.length >= 32) ok('CUSTOMER_REF_SECRET');
else
  fail(
    'CUSTOMER_REF_SECRET falta o tiene menos de 32 caracteres (sin ella las ventas se guardan sin cliente)',
    `Genera una con: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))" y no la cambies después.`,
  );

const provider = (process.env.AI_PROVIDER ?? 'groq').toLowerCase();
const aiKey = { groq: 'GROQ_API_KEY', google: 'GOOGLE_GENERATIVE_AI_API_KEY', openai: 'OPENAI_API_KEY' }[provider];
if (aiKey && !isPlaceholder(process.env[aiKey]?.trim() ?? '')) ok(`${aiKey} (Nex con ${provider})`);
else warn(`Falta la clave de IA para AI_PROVIDER=${provider}`, 'Nex no responderá hasta configurarla. El resto funciona.');

const programId = process.env.RECEIPTS_PROGRAM_ID?.trim() ?? '';
const receiptsSecret = process.env.RECEIPTS_AUTHORITY_SECRET?.trim() ?? '';
if (programId && receiptsSecret) ok('RECEIPTS_PROGRAM_ID y RECEIPTS_AUTHORITY_SECRET (recibos on-chain)');
else
  warn(
    'Faltan RECEIPTS_PROGRAM_ID o RECEIPTS_AUTHORITY_SECRET',
    'Los pagos se confirman igual, pero sin registrar el recibo en el programa on-chain. Ver README → Programa on-chain.',
  );

if (failures > 0 && (!url || isPlaceholder(serviceKey))) {
  console.log('\nCompleta las variables de Supabase y vuelve a ejecutar.\n');
  process.exit(1);
}

// --- Base de datos ------------------------------------------------------------
console.log(`\nBase de datos (esperada: schema.sql versión ${SCHEMA_VERSION})`);

const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
const anon = createClient(url, anonKey, { auth: { persistSession: false } });

function explain(error: PostgrestError) {
  if (error.code === '42P01' || error.code === 'PGRST205') return 'la tabla no existe';
  if (error.code === '42703') return 'falta una columna';
  if (error.code === '42501') return 'sin permisos (faltan los GRANT de la v3)';
  return `${error.code ?? ''} ${error.message}`.trim();
}

for (const table of ['stores', 'products', 'orders'] as const) {
  const { error } = await admin.from(table).select('id').limit(1);
  if (error) fail(`Tabla ${table}: ${explain(error)}`, RUN_SCHEMA);
  else ok(`Tabla ${table}`);
}

const columns: [table: 'stores' | 'orders', column: string, version: string][] = [
  ['stores', 'description', 'v8'],
  ['stores', 'cover_image_url', 'v6'],
  ['orders', 'recipient_address', 'v2'],
  ['orders', 'customer_ref', 'v4'],
  ['orders', 'receipt_address', 'v5'],
  ['orders', 'receipt_signature', 'v5'],
  ['orders', 'expires_at', 'v9'],
  ['orders', 'stock_reserved', 'v9'],
];
for (const [table, column, version] of columns) {
  const { error } = await admin.from(table).select(column).limit(1);
  if (error) fail(`Columna ${table}.${column} (${version}): ${explain(error)}`, RUN_SCHEMA);
  else ok(`Columna ${table}.${column}`);
}

const { error: limitsTableError } = await admin.from('api_rate_limits').select('bucket').limit(1);
if (limitsTableError) fail(`Tabla api_rate_limits: ${explain(limitsTableError)}`, RUN_SCHEMA);
else ok('Tabla de límites persistentes');

const { error: rateLimitRpcError } = await admin.rpc('consume_rate_limit', {
  p_bucket: 'owner',
  p_key_hash: '0'.repeat(64),
  p_limit: 1,
  p_window_seconds: 60,
});
if (rateLimitRpcError) fail(`Función consume_rate_limit: ${rateLimitRpcError.message}`, RUN_SCHEMA);
else {
  // Retira el registro sintético creado por la comprobación.
  await admin.from('api_rate_limits').delete().eq('bucket', 'owner').eq('key_hash', '0'.repeat(64));
  ok('Función consume_rate_limit');
}

const { data: mediaBucket, error: mediaBucketError } = await admin.storage.getBucket('vertice-store-media');
if (mediaBucketError || !mediaBucket) fail('Bucket de imágenes Vertice', RUN_SCHEMA);
else ok('Bucket público de imágenes Vertice');

const { error: rpcError } = await admin.rpc('mark_order_paid', {
  p_order_id: '00000000-0000-4000-8000-000000000000',
  p_tx_signature: 'db-check',
  p_customer_ref: null,
});
if (rpcError?.message.includes('ORDER_NOT_FOUND')) ok('Función mark_order_paid (v4)');
else if (rpcError?.code === 'PGRST202')
  fail('Función mark_order_paid desactualizada (no acepta p_customer_ref)', RUN_SCHEMA);
else fail(`Función mark_order_paid: respuesta inesperada (${rpcError?.message ?? 'sin error'})`, RUN_SCHEMA);

const { error: anonError } = await anon.from('products').select('id').limit(1);
if (anonError) fail(`El catálogo público no se puede leer: ${explain(anonError)}`, RUN_SCHEMA);
else ok('Catálogo público legible sin sesión');

const { error: anonOrders } = await anon.from('orders').select('id').limit(1);
if (anonOrders) ok('Las órdenes NO son legibles sin sesión (correcto)');
else
  fail(
    'Las órdenes se pueden leer sin sesión',
    'Revisa los GRANT de orders: anon no debe tener SELECT. Vuelve a ejecutar schema.sql.',
  );

console.log(failures === 0 ? '\nTodo al día.\n' : `\n${failures} problema(s). Sigue las indicaciones de arriba.\n`);
process.exit(failures === 0 ? 0 : 1);
