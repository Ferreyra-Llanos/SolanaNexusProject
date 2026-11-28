# Vertice

**Catálogo digital y cobros en stablecoins para emprendedores y pymes de Latinoamérica, sobre Solana.**

Vertice permite que un comercio publique una tienda, comparta su catálogo y cobre con Solana Pay. Cada orden pagada se verifica contra la transacción de Solana y puede auditarse mediante el Memo de pago y un recibo inmutable creado por nuestro programa Rust/Anchor. Nex, el asistente de IA, ayuda a los comercios a consultar sus ventas y a los compradores a encontrar productos.

- **Programa Anchor en Devnet:** [`DFBRGnNprceRoALs1vSevLDZzafiYt1HrKmLCanUoLfK`](https://explorer.solana.com/address/DFBRGnNprceRoALs1vSevLDZzafiYt1HrKmLCanUoLfK?cluster=devnet)
- **Demo en vivo:** pendiente
- **Video demo:** pendiente
- **Licencia:** MIT

## Problema y solución

Muchas pymes venden por redes sociales y cobran en efectivo o por transferencia. Vertice les ofrece un catálogo público y un checkout en Solana, además de un registro verificable de cada cobro. El comprador puede pagar desde una wallet compatible; el comercio administra productos, inventario y ventas desde un panel.

## Funcionalidades

### Para comercios

- Registro, inicio de sesión y configuración inicial de tienda.
- Edición del nombre, slug y wallet de cobro.
- Descripción del negocio de hasta 180 caracteres, visible en las tarjetas del directorio.
- Carga de portadas y fotos de producto desde el dispositivo, guardadas en Supabase Storage.
- Alta, edición y eliminación de productos, con precio, stock y foto cargada a la tienda.
- Panel de ventas con filtros de 7, 30 y 90 días, ingresos, cantidad de órdenes, ticket promedio, conversión del checkout y comparación con el período anterior.
- Gráficos por día y hora, productos destacados, clientes recurrentes y alertas de inventario.
- Nex en el panel: consulta métricas y productos mediante herramientas conectadas a datos de la tienda autenticada.

### Para compradores

- Directorio de tiendas en `/tiendas` y tienda pública en `/tienda/[slug]`.
- Carrito, checkout y pago en SOL o USDC de Devnet mediante Solana Pay.
- Pago con una wallet compatible en el navegador o mediante QR cuando la wallet lo soporte.
- Página de comprobante `/pedido/[id]`, con estado, hash, firma, enlace al explorador y opción de imprimir o guardar como PDF. La página permite recalcular el hash y comprobar el recibo on-chain.
- `/mis-pedidos` recupera pedidos guardados en el navegador de ese dispositivo.
- `/mis-compras` permite consultar compras asociadas a una wallet mediante una firma temporal; no se almacena la dirección de wallet.
- Nex público ayuda a buscar tiendas y productos del catálogo.

## Cómo funciona un pago

1. El servidor valida los productos y calcula los precios y el total; crea la orden `PENDING` en Supabase con referencia única y hash SHA-256 de su contenido.
2. El checkout genera una solicitud Solana Pay con destinatario, monto, token, referencia y Memo con el hash de la orden.
3. El comprador firma y envía el pago en Solana Devnet.
4. `/api/verify` busca y verifica la transacción: red, destinatario, monto, mint, referencia y Memo. La base cambia la orden a `PAID` de forma atómica y guarda la firma.
5. Después de confirmar el pago, el servidor intenta registrar un recibo con el programa Anchor. La PDA se deriva de `receipt` y el hash de la orden; el recibo incluye comercio, mint, monto y firma de pago.
6. El comercio y el comprador pueden abrir los enlaces de auditoría desde ventas o desde el comprobante.

Un pago del monto correcto que no incluya la referencia y el Memo esperados se detecta como pago no vinculado, pero no confirma la orden automáticamente.

## Arquitectura y tecnologías

| Área | Tecnología |
|---|---|
| Aplicación web | Next.js 16 App Router, React 19, TypeScript, Tailwind CSS |
| Datos y autenticación | Supabase, PostgreSQL, Supabase Auth y RLS |
| Pagos y wallets | Solana Devnet, `@solana/kit`, Solana Pay, Wallet Standard y `@solana/react` |
| Recibos verificables | Rust, Anchor y cuentas PDA |
| Asistente | Vercel AI SDK, Groq por defecto, Google Gemini u OpenAI configurables |
| Pruebas | Vitest, pruebas unitarias aisladas de red y un proyecto de integración Devnet |

La aplicación usa Route Handlers para checkout, verificación, Nex y compras. Las operaciones de dueño están autenticadas y filtradas por la tienda. Las tablas públicas solo exponen los datos requeridos por el catálogo, de acuerdo con las políticas RLS.

## Rutas principales

| Ruta | Uso |
|---|---|
| `/` | Portada y acceso a la plataforma |
| `/login` | Registro e inicio de sesión |
| `/onboarding` | Creación de la tienda del comercio |
| `/productos` | Gestión de productos y wallet de cobro |
| `/ventas` | Métricas, clientes y órdenes |
| `/asistente` | Nex para el comercio |
| `/tiendas` | Directorio público |
| `/tienda/[slug]` | Catálogo y checkout público |
| `/pedido/[id]` | Comprobante y verificación de una orden |
| `/mis-pedidos` | Pedidos guardados en el dispositivo |
| `/mis-compras` | Compras consultadas mediante firma de wallet |
| `/api/checkout` | Creación de órdenes pendientes |
| `/api/verify` | Verificación y confirmación de pagos |
| `/api/chat` | Nex autenticado para comercios |
| `/api/nex` | Nex para búsqueda pública del catálogo |
| `/api/mis-compras` | Consulta firmada de compras del usuario |

## Datos y privacidad

El esquema vive en [`supabase/schema.sql`](supabase/schema.sql) y actualmente está en **versión 8**. Define `stores`, `products` y `orders`, sus índices, restricciones, políticas RLS y la función atómica que marca una orden como pagada. Las tiendas incluyen una descripción opcional de hasta 180 caracteres. También crea el bucket público `vertice-store-media`: cualquier visitante puede ver imágenes, mientras que la carga y el borrado se limitan al dueño y a las carpetas de su tienda. Desde `/productos` se pueden subir portadas y fotos de producto JPG, PNG o WebP de hasta 5 MB. Las órdenes conservan un snapshot de los productos y precios al momento del checkout.

Las estadísticas de clientes usan `HMAC(CUSTOMER_REF_SECRET, tienda + wallet)`. La wallet no se guarda y la misma persona obtiene una huella distinta en cada tienda. Nex recibe métricas agregadas o información pública del catálogo; no necesita wallets, emails ni identificadores internos. Los mensajes se limitan y se redactan para ocultar datos sensibles antes de llamar al proveedor de IA.

La limitación actual de consultas de IA se guarda en memoria del proceso. Para despliegues con varias instancias se debe mover a almacenamiento compartido. Revisa la configuración de retención y privacidad del proveedor de IA que elijas; Groq es el proveedor predeterminado y el proyecto recomienda activar Zero Data Retention.

## Requisitos

- Node.js 20 o superior y npm.
- Un proyecto de Supabase con Auth habilitado.
- Acceso a Solana Devnet. Para cobrar con USDC de prueba, una wallet con USDC Devnet; para el flujo alternativo en SOL, SOL de Devnet.
- Una clave de API para Nex si se va a usar el asistente.
- Rust, Solana CLI y Anchor solo si se necesita compilar o desplegar el programa on-chain.

## Puesta en marcha local

1. Instala dependencias:

   ```bash
   npm install
   ```

2. Copia `.env.example` como `.env.local` y completa las variables. Las claves de servidor son secretas; no las publiques ni les agregues el prefijo `NEXT_PUBLIC_`.

   ```bash
   cp .env.example .env.local
   ```

   En PowerShell:

   ```powershell
   Copy-Item .env.example .env.local
   ```

3. Configura en `.env.local`:

   - `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` (publishable key).
   - `SUPABASE_SERVICE_ROLE_KEY` (secret key de servidor, necesaria para operaciones privilegiadas).
   - `NEXT_PUBLIC_APP_URL`, normalmente `http://localhost:3000`.
   - `NEXT_PUBLIC_SOLANA_RPC_URL`, opcional; por defecto se usa el RPC público de Devnet.
   - `NEXT_PUBLIC_USDC_MINT`, mint de USDC en Devnet. Si se deja vacío, los cobros se hacen en SOL.
   - `CUSTOMER_REF_SECRET`, secreto estable para las huellas anónimas. Se genera con:

     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```

     Guárdalo de forma segura y no lo cambies después, porque dejarían de coincidir las huellas existentes.

   - `RECEIPTS_PROGRAM_ID` y `RECEIPTS_AUTHORITY_SECRET` para los recibos Anchor. La clave de autoridad solo se usa en el servidor.
   - `AI_PROVIDER` (`groq`, `google` u `openai`), la clave correspondiente y, opcionalmente, `AI_MODEL`.

4. En Supabase, abre **SQL Editor** y ejecuta completo `supabase/schema.sql`. El script es re-ejecutable y no borra los datos existentes. Después de actualizar el código que cambie el esquema, vuelve a ejecutarlo en cada proyecto Supabase.

5. En **Authentication → URL Configuration**, configura `http://localhost:3000` como Site URL y agrega `http://localhost:3000/auth/callback` a Redirect URLs. Para desarrollo local se puede desactivar la confirmación de email.

6. Comprueba la configuración de base de datos y arranca la aplicación:

   ```bash
   npm run db:check
   npm run dev
   ```

   Abre `http://localhost:3000`. En Windows, si PowerShell no permite ejecutar `npm`, usa `npm.cmd`.

## Programa de recibos Anchor

El código del programa está en [`anchor/programs/emprendechain_receipts/src/lib.rs`](anchor/programs/emprendechain_receipts/src/lib.rs). `initialize_config` crea la configuración y fija la autoridad; `register_receipt` crea un recibo único por hash; `set_authority` permite rotar la clave autorizada. Solo la autoridad puede registrar recibos y una PDA existente impide duplicar un recibo para la misma orden.

El programa ya está desplegado en Devnet con la dirección indicada al inicio. Si despliegas otra instancia, actualiza `RECEIPTS_PROGRAM_ID` y sigue las instrucciones de Anchor del proyecto. Para inicializar la autoridad del servidor:

```bash
npm run receipts:setup
```

La autoridad necesita SOL de Devnet para las rentas de las cuentas de recibo. El cliente TypeScript que construye las instrucciones está en [`src/lib/receipts.ts`](src/lib/receipts.ts).

Compilación y despliegue local (requiere Solana CLI y Anchor):

```bash
cd anchor
anchor keys sync
anchor build
anchor deploy --provider.cluster devnet
```

También se puede compilar y desplegar desde Solana Playground. Luego actualiza la dirección del programa y ejecuta `npm run receipts:setup`.

## Pruebas y comandos

| Comando | Descripción |
|---|---|
| `npm run dev` | Servidor local de desarrollo |
| `npm run build` | Build de producción |
| `npm start` | Inicia el build de producción |
| `npm run lint` | ESLint |
| `npm test` | Pruebas unitarias con Vitest, sin llamadas a red |
| `npm run test:watch` | Vitest en modo interactivo |
| `npm run test:devnet` | Flujo de pagos de integración en Solana Devnet |
| `npm run db:check` | Compara configuración y esquema con lo esperado |
| `npm run db:backfill-customers` | Completa huellas anónimas en órdenes antiguas; admite `-- --dry-run` |
| `npm run receipts:setup` | Prepara la autoridad e inicializa el programa de recibos |

Las pruebas unitarias cubren importes, hash, construcción de pagos, recibos, métricas, validaciones, compras y flujos de wallet. `test:devnet` necesita una billetera de prueba y saldo de Devnet; el faucet automático puede no estar disponible. La compra real de extremo a extremo con Phantom en Devnet fue probada el 28/11/2026.

## Límites conocidos y próximos pasos

- El checkout comprueba el stock, pero todavía no lo reserva; compras simultáneas pueden exceder la última unidad.
- Las órdenes pendientes no expiran automáticamente. La expiración debe contemplar pagos que lleguen tarde.
- La conversión de SOL a precio de USDC no está implementada: si `NEXT_PUBLIC_USDC_MINT` queda vacío, el monto numérico se cobra en SOL.
- El directorio carga como máximo 500 tiendas y la búsqueda actual es por nombre en el navegador.
- `/ventas` muestra las últimas 100 órdenes y no tiene filtros ni paginación de historial.
- Las métricas de fecha y algunas vistas usan UTC; otras gráficas se ajustan a la zona horaria del navegador.
- El límite público de `/api/checkout` está pendiente; el límite de Nex en memoria no es compartido entre instancias.
- Si el comprador cierra el modal antes de la confirmación, puede perder la vista del comprobante aunque la orden se confirme.
- No hay pruebas automatizadas de las rutas de checkout y verificación; la integración Devnet y las compras manuales cubren parte de ese flujo.
- El dashboard todavía requiere una pasada completa de pruebas con una cuenta Supabase real y Nex requiere validación con una clave de proveedor real.

El registro priorizado, incluyendo tareas completadas y pasos de validación, está en [`PENDIENTES.md`](PENDIENTES.md). La documentación preparada para la entrega del hackathon está en [`docs/entrega-hackathon.md`](docs/entrega-hackathon.md).

## Estructura del repositorio

```text
src/app/                 Páginas, layouts y Route Handlers de Next.js
src/lib/                 Supabase, pagos, recibos, privacidad, métricas y validación
src/types/               Tipos de datos y contratos de API
src/test/                Dobles de prueba
supabase/schema.sql      Esquema, políticas RLS y migraciones re-ejecutables
anchor/                  Programa Rust/Anchor de recibos
scripts/                 Comprobación de DB, configuración Anchor y backfill
docs/                    Material de entrega y documentación complementaria
```

## Contribuir

Antes de modificar APIs o convenciones de Next.js, consulta la documentación instalada en `node_modules/next/dist/docs/`, como indica [`AGENTS.md`](AGENTS.md). Para cambios de base de datos, modifica `supabase/schema.sql` con migraciones re-ejecutables, incrementa su versión y actualiza el README si cambia la configuración o el comportamiento.

## Licencia

Este proyecto se distribuye bajo la licencia MIT. Consulta [`LICENSE`](LICENSE).
