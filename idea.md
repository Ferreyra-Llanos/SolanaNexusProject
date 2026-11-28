Actúa como un Arquitecto de Software Senior especialista en Web3 (Solana), Next.js y aplicaciones con IA. Vamos a construir el MVP completo de **EMPRENDECHAIN**, una plataforma para emprendedores y pymes con catálogo digital, cobros mediante Solana Pay, historial verificable on-chain usando SPL Memo y un asistente de IA para administrar ventas.

### 1. Stack Tecnológico (100% TypeScript)
- **Framework:** Next.js 15+ (App Router, TypeScript, Server Actions y Route Handlers) + Tailwind CSS + Lucide Icons.
- **Blockchain (Solana Devnet):** `@solana/web3.js`, `@solana/pay`, `@solana/spl-memo`, `bignumber.js` y `qrcode.react` (no usamos contratos en Rust/Anchor; toda la verificación on-chain se hace mediante transacciones de Solana Pay con `reference` única y el campo `memo` conteniendo el hash SHA-256 de la orden).
- **Base de Datos y Auth:** Supabase (`@supabase/supabase-js` y `@supabase/ssr`).
- **Asistente de IA:** Vercel AI SDK (`ai` + `@ai-sdk/google` o `@ai-sdk/openai`) con *Tool Calling* para consultar métricas reales desde Supabase sin inventar datos.

### 2. Esquema de Base de Datos (Genera primero `supabase/schema.sql`)
Crea el script SQL listo para ejecutar en Supabase con las siguientes tablas y políticas básicas (RLS):
1. `stores`: `id` (uuid, PK), `owner_id` (uuid, FK auth.users), `name` (text), `slug` (text, unique), `wallet_address` (text, dirección Solana del comercio), `created_at` (timestamptz).
2. `products`: `id` (uuid, PK), `store_id` (uuid, FK stores), `name` (text), `description` (text), `price_usdc` (numeric), `stock` (int), `image_url` (text), `created_at` (timestamptz).
3. `orders`: `id` (uuid, PK), `store_id` (uuid, FK stores), `items` (jsonb), `total_usdc` (numeric), `status` (text: `'PENDING' | 'PAID' | 'FAILED'`), `reference_key` (text, unique, PublicKey en base58), `order_hash` (text, SHA-256 del detalle de la orden), `tx_signature` (text, nullable), `created_at` (timestamptz).

### 3. Módulos y Flujos Requeridos
Implementa la aplicación siguiendo esta estructura de carpetas y requerimientos funcionales:

- **`src/lib/solana.ts`**:
  - Conexión a Solana Devnet (`clusterApiUrl('devnet')` o variable de entorno `NEXT_PUBLIC_SOLANA_RPC_URL`).
  - Función `generateOrderHash(orderData)` usando Web Crypto API / `crypto` nativo para obtener un SHA-256 determinístico.
  - Función `createSolanaPayUrl({ recipient, amount, reference, memo, label, message })` usando `encodeURL` de `@solana/pay` (soportando pagos en SOL o SPL Token USDC Devnet mediante variable de entorno `NEXT_PUBLIC_USDC_MINT`).
  - Función `verifySolanaTransaction(connection, reference, expectedRecipient, expectedAmount, expectedMemo)` usando `findReference` y `validateTransfer`, verificando además que la transacción incluya el `order_hash` en el Memo.

- **`src/app/api/checkout/route.ts`**:
  - Recibe `storeId` e `items`. Calcula el total en servidor, genera una `Keypair.generate().publicKey` como `reference_key`, calcula el `order_hash`, inserta la orden en `orders` con estado `PENDING` y devuelve el `orderId`, `orderHash` y la `solanaPayUrl`.

- **`src/app/api/verify/route.ts`**:
  - Recibe `orderId`. Consulta la orden en Supabase y llama a `verifySolanaTransaction`. Si la transacción está confirmada en Devnet, actualiza la orden a `PAID`, guarda el `tx_signature`, descuenta el stock de los productos y devuelve el enlace directo a `https://solana.com[signature]?cluster=devnet`.

- **`src/app/(public)/tienda/[slug]/page.tsx`**:
  - Catálogo digital público y responsive del emprendedor con carrito de compras.
  - Al finalizar compra, llama a `/api/checkout`, muestra un modal con el código QR (`qrcode.react`) de Solana Pay, el hash de integridad de la orden y hace *polling* automático cada 3 segundos a `/api/verify` hasta confirmar el pago y mostrar el comprobante verificable.

- **`src/app/(dashboard)/productos/page.tsx` y `src/app/(dashboard)/ventas/page.tsx`**:
  - Panel del emprendedor para configurar su billetera Solana, crear/editar productos e inspeccionar el **Historial Verificable de Operaciones**, mostrando para cada venta pagada su `order_hash` y un botón directo para auditar la transacción y el memo en Solana Explorer.

- **`src/app/api/chat/route.ts` y `src/app/(dashboard)/asistente/page.tsx`**:
  - Asistente de IA integrado en el dashboard usando Vercel AI SDK (`streamText` + `useChat`).
  - Define herramientas (*tools*) conectadas a Supabase filtradas por `storeId`: `getSalesSummary` (ingresos totales, cantidad de ventas y ticket promedio por período), `getTopProducts` (productos más vendidos) y `getLowStockProducts` (alertas de inventario).

### 4. Reglas de Ejecución Paso a Paso
No generes todo el código de golpe si eso compromete la calidad. Trabaja de forma incremental y pregúntame antes de pasar al siguiente paso:
1. **Paso 1:** Analiza el workspace actual, lista los comandos de instalación de dependencias necesarias y genera el archivo `.env.example` junto con `supabase/schema.sql`.
2. **Paso 2:** Crea las utilidades base (`src/lib/supabase.ts`, `src/lib/solana.ts` y `src/types/database.ts`).
3. **Paso 3:** Implementa los endpoints de backend (`/api/checkout` y `/api/verify`).
4. **Paso 4:** Construye la tienda pública (`/tienda/[slug]`) con el modal de pago QR y verificación en tiempo real.
5. **Paso 5:** Construye el dashboard de gestión (`/productos`, `/ventas`) y el asistente de IA (`/api/chat` + `/asistente`).

Empieza ahora mismo ejecutando el **Paso 1**.
