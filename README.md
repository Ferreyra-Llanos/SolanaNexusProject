# EMPRENDECHAIN

**Catálogo digital y cobros en stablecoins para emprendedores y pymes, sobre Solana.**

Un emprendedor crea su tienda en minutos, publica sus productos y cobra en **USDC con
Solana Pay** (un QR, sin banco ni pasarela). Cada venta queda con un **historial
verificable**: el hash SHA-256 de la orden va en el Memo del pago y, además, un
**programa propio en Rust/Anchor** registra un recibo inmutable on-chain. **Nex**, un
asistente de IA, ayuda al dueño a entender sus ventas y a los clientes a encontrar
productos, sin exponer datos privados.

- **Programa on-chain (Devnet):** `DFBRGnNprceRoALs1vSevLDZzafiYt1HrKmLCanUoLfK`
  — [ver en Solana Explorer](https://explorer.solana.com/address/DFBRGnNprceRoALs1vSevLDZzafiYt1HrKmLCanUoLfK?cluster=devnet)
- **Demo en vivo:** DEMO_URL_PENDIENTE
- **Video demo (< 3 min):** VIDEO_URL_PENDIENTE
- **Licencia:** MIT (código abierto)

> **English summary.** EmprendeChain is an open-source storefront for small businesses
> in Latin America: merchants publish a catalog and get paid in USDC via Solana Pay.
> Every sale is verifiable on-chain twice: the order's SHA-256 hash is written in the
> payment's Memo, and our own Rust/Anchor program (`emprendechain_receipts`, deployed
> on devnet at the address above) stores an immutable receipt PDA per order. "Nex", an
> AI assistant (owner analytics + shopper search), only receives the minimum data it
> needs and redacts secrets before calling the model.

## Qué resuelve

Las pymes de la región venden por redes sociales y cobran con transferencias o
efectivo: no tienen catálogo, cobrar online es caro y no queda un registro confiable
de las ventas. EmprendeChain les da:

| Necesidad | Solución |
|---|---|
| Catálogo digital | Panel para crear la tienda y sus productos; tienda pública `/tienda/<slug>` y directorio `/tiendas` con buscador |
| Cobrar online barato | Solana Pay con USDC (Devnet): el cliente escanea un QR con su wallet; comisiones de fracciones de centavo |
| Historial verificable | Hash SHA-256 de la orden en el Memo del pago + recibo on-chain en el programa `emprendechain_receipts` |
| Administrar ventas | Estadísticas en `/ventas` y Nex, asistente de IA que responde con datos reales |
| Privacidad | Clientes anónimos (HMAC por tienda, nunca se guarda la wallet) y Nex con datos mínimos |

## Arquitectura

```
Comprador (wallet)                 Servidor Next.js                     Solana Devnet
──────────────────                 ────────────────                     ─────────────
1. Carrito → /api/checkout  ─────► crea orden (Supabase), reference,
                                   order_hash y URL Solana Pay
2. Escanea el QR y paga  ───────────────────────────────────────────►  Transferencia USDC
                                                                        + reference + Memo(order_hash)
3. La tienda consulta /api/verify ► valida destinatario, monto, token,
                                   reference y memo on-chain
                                   marca la orden PAID (atómico)
                                   └─ después de responder:
                                      register_receipt ──────────────►  Programa emprendechain_receipts
                                                                        PDA ["receipt", order_hash]
```

- **Frontend y API:** Next.js 16 (App Router), React 19, Tailwind.
- **Base de datos y auth:** Supabase (Postgres + RLS).
- **Solana:** `@solana/kit`, `@solana/pay`, `@solana-program/*` y el programa propio en Rust/Anchor.
- **IA:** Vercel AI SDK con Groq (plan gratuito, Zero Data Retention).

## Programa on-chain: `emprendechain_receipts` (Rust / Anchor)

Código: [`anchor/programs/emprendechain_receipts/src/lib.rs`](anchor/programs/emprendechain_receipts/src/lib.rs)

| Instrucción | Qué hace |
|---|---|
| `initialize_config` | Crea la PDA `["config"]` y fija la **autoridad** (el servidor) que puede registrar recibos. Una sola vez. |
| `register_receipt(order_hash, store_wallet, mint, amount, payment_signature)` | Crea la PDA `["receipt", order_hash]` con el recibo inmutable de una venta pagada. Si ya existe, falla: **no se puede duplicar**. Emite el evento `ReceiptRegistered`. |
| `set_authority(new_authority)` | Rota la clave del servidor. |

Cuentas:

- `Config { authority, receipt_count, bump }`
- `Receipt { order_hash, store_wallet, mint, amount, payment_signature, registered_at, bump }`

Seguridad: solo la autoridad configurada (`has_one = authority`) puede registrar
recibos, así nadie puede publicar recibos falsos a nombre de una tienda. Montos en
cero, hashes vacíos y wallets inválidas se rechazan. Cualquier persona puede leer
un recibo derivando la PDA desde el `order_hash` que ve en su comprobante.

Cliente TypeScript (sin dependencias de Anchor): [`src/lib/receipts.ts`](src/lib/receipts.ts)
arma la instrucción con la codificación Borsh de Anchor, deriva las PDAs y firma con
`@solana/kit`. `/api/verify` registra el recibo con `after()` para no demorar al
comprador, y `/ventas` muestra el enlace "Recibo on-chain".

### Compilar y desplegar el programa

Opción A — sin instalar nada: [Solana Playground](https://beta.solpg.io)

1. Crea un proyecto **Anchor**, pega `lib.rs` y pulsa **Build**.
2. Conecta la wallet de Playground (Devnet), carga SOL desde https://faucet.solana.com y pulsa **Deploy**.
3. Copia el *Program ID* a `RECEIPTS_PROGRAM_ID` en `.env.local`.

Opción B — local, con [Solana CLI y Anchor](https://solana.com/docs/intro/installation):

```bash
cd anchor
anchor keys sync      # actualiza declare_id! con tu keypair del programa
anchor build
anchor deploy --provider.cluster devnet
```

Después, en la raíz del proyecto:

```bash
npm run receipts:setup   # genera la clave de la autoridad, muestra su saldo e inicializa el programa
```

La autoridad necesita un poco de SOL de Devnet (cada recibo cuesta ~0,0015 SOL de alquiler).

## Puesta en marcha

Requisitos: Node.js 20 o superior y un proyecto propio de Supabase (cada persona
del equipo usa el suyo).

1. `npm install`
2. Copia `.env.example` a `.env.local` y complétalo:
   - Claves de Supabase: Project Settings → API Keys.
   - `CUSTOMER_REF_SECRET`: genera una vez con
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
     y **no la cambies después**.
   - `RECEIPTS_PROGRAM_ID` (dirección de arriba) y `RECEIPTS_AUTHORITY_SECRET`
     (la genera `npm run receipts:setup`).
   - La clave del proveedor de IA que uses para Nex.
3. En Supabase → SQL Editor, ejecuta **completo** `supabase/schema.sql`.
4. En Supabase → Authentication → URL Configuration: Site URL `http://localhost:3000`
   y Redirect URL `http://localhost:3000/auth/callback`. Para desarrollo conviene
   desactivar "Confirm email".
5. `npm run db:check` debe terminar en "Todo al día".
6. `npm run receipts:setup` (una vez) para la autoridad de recibos.
7. `npm run dev` y abre http://localhost:3000

En Windows, si PowerShell bloquea `npm`, usa `npm.cmd` (por ejemplo `npm.cmd run dev`).

### Probar un pago de punta a punta (Devnet)

1. Crea tu tienda en el panel, configura una wallet de cobro y agrega un producto.
2. Con otra wallet (Phantom en Devnet) con SOL y USDC de prueba
   (https://faucet.solana.com y https://faucet.circle.com), abre `/tienda/<slug>`,
   agrega al carrito y paga escaneando el QR.
3. La tienda confirma el pago en segundos; en `/ventas` aparecen el enlace a la
   transacción (con el Memo) y el **Recibo on-chain** del programa.

## Mantener la base de datos al día (importante en equipo)

Los cambios de base de datos **no** viajan con `git pull`: cada uno tiene que
aplicarlos en su propio Supabase.

- `supabase/schema.sql` es **re-ejecutable**: se puede correr entero cuantas veces
  haga falta y deja la base en la última versión sin borrar datos. Su número de
  versión y las novedades están al principio del archivo.
- Después de cada `git pull` que cambie `schema.sql`:
  1. Ejecútalo completo en el SQL Editor de tu Supabase.
  2. Corre `npm run db:check` para confirmar.
- Orden: primero el SQL y después el código nuevo. Si el código llega antes,
  `/api/verify` sigue confirmando pagos, pero avisa en la terminal que la base
  está desactualizada.
- Quien edite `schema.sql`: cada cambio debe ser re-ejecutable
  (`IF NOT EXISTS`, `OR REPLACE`, `DROP ... IF EXISTS`) y subir el número de versión.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Pruebas unitarias (rápidas, sin red), incluida la codificación de instrucciones del programa |
| `npm run test:devnet` | Pagos reales en Solana Devnet con una billetera de prueba (ver abajo) |
| `npm run db:check` | Revisa tu `.env.local` y tu Supabase contra `schema.sql` |
| `npm run receipts:setup` | Genera la autoridad de recibos, muestra su saldo e inicializa el programa on-chain |
| `npm run db:backfill-customers` | Completa el cliente anónimo de ventas viejas (agrega `-- --dry-run` para probar sin guardar) |
| `npm run lint` | ESLint |

### Prueba con pagos reales en Devnet

`npm run test:devnet` crea una billetera de prueba en `.devnet-payer.json`
(ignorada por git). El faucet automático de Devnet suele estar deshabilitado:
si la prueba lo indica, carga SOL de prueba en la dirección que muestra desde
https://faucet.solana.com (red Devnet) y vuelve a ejecutar.

## Nex: asistente de IA

- **Para dueños** (`/asistente`): ventas, productos más vendidos y stock, con
  herramientas que consultan solo la tienda del usuario (RLS).
- **Para clientes** (botón flotante en `/tiendas` y en cada tienda): busca productos
  y tiendas en el catálogo público y responde con enlaces.
- **Privacidad:** Nex solo recibe cifras agregadas y datos públicos del catálogo
  (nunca wallets, emails ni IDs internos); antes de llamar al modelo se ocultan
  claves, tokens, claves privadas, emails y tarjetas; hay límite de consultas por
  usuario/IP; el proveedor por defecto (Groq) se usa con Zero Data Retention.

## Privacidad de los compradores

Las estadísticas de clientes usan una huella anónima por tienda
(`HMAC(CUSTOMER_REF_SECRET, tienda + wallet)`): la dirección de la wallet nunca
se guarda, y la misma persona tiene huellas distintas en tiendas distintas.
Ver `src/lib/customer-ref.ts`.

## Pendientes

Ver [PENDIENTES.md](PENDIENTES.md).
