# EMPRENDECHAIN

Catálogo digital para emprendedores y pymes, con cobros por Solana Pay (Devnet),
historial de ventas verificable on-chain (hash de la orden en el Memo de la
transacción) y Nex, un asistente de IA para dueños y clientes.

Stack: Next.js 16 · Supabase · `@solana/pay` 1.x + `@solana/kit` · Vercel AI SDK.

## Puesta en marcha

Requisitos: Node.js 20 o superior y un proyecto propio de Supabase (cada persona
del equipo usa el suyo).

1. `npm install`
2. Copia `.env.example` a `.env.local` y complétalo:
   - Claves de Supabase: Project Settings → API Keys.
   - `CUSTOMER_REF_SECRET`: genera una vez con
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
     y **no la cambies después**.
   - La clave del proveedor de IA que uses para Nex.
3. En Supabase → SQL Editor, ejecuta **completo** `supabase/schema.sql`.
4. En Supabase → Authentication → URL Configuration: Site URL `http://localhost:3000`
   y Redirect URL `http://localhost:3000/auth/callback`. Para desarrollo conviene
   desactivar "Confirm email".
5. `npm run db:check` debe terminar en "Todo al día".
6. `npm run dev` y abre http://localhost:3000

En Windows, si PowerShell bloquea `npm`, usa `npm.cmd` (por ejemplo `npm.cmd run dev`).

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
| `npm test` | Pruebas unitarias (rápidas, sin red) |
| `npm run test:devnet` | Pagos reales en Solana Devnet con una billetera de prueba (ver abajo) |
| `npm run db:check` | Revisa tu `.env.local` y tu Supabase contra `schema.sql` |
| `npm run db:backfill-customers` | Completa el cliente anónimo de ventas viejas (agrega `-- --dry-run` para probar sin guardar) |
| `npm run lint` | ESLint |

### Prueba con pagos reales en Devnet

`npm run test:devnet` crea una billetera de prueba en `.devnet-payer.json`
(ignorada por git). El faucet automático de Devnet suele estar deshabilitado:
si la prueba lo indica, carga SOL de prueba en la dirección que muestra desde
https://faucet.solana.com (red Devnet) y vuelve a ejecutar.

## Privacidad de los compradores

Las estadísticas de clientes usan una huella anónima por tienda
(`HMAC(CUSTOMER_REF_SECRET, tienda + wallet)`): la dirección de la wallet nunca
se guarda, y la misma persona tiene huellas distintas en tiendas distintas.
Ver `src/lib/customer-ref.ts`.

## Pendientes

Ver [PENDIENTES.md](PENDIENTES.md).
