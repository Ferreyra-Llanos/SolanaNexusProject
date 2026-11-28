# Pendientes de VERTICE

Cosas que quedaron para después de cada paso del MVP. Marca con `[x]` lo que se resuelva.

## Configuración y pruebas

- [ ] **Verificar `.env.local`**: el archivo ya existe; confirmar que las claves reales de Supabase y `CUSTOMER_REF_SECRET` estén completas, configurar una clave de IA para Nex y ejecutar `npm run db:check` contra la base del equipo.
- [ ] **Ejecutar `supabase/schema.sql` versión 8** en Supabase. Si ya se había ejecutado una versión anterior, volver a ejecutarlo para agregar `stores.description`, las imágenes y el bucket con sus políticas.
- [x] **Probar el flujo completo en Devnet**: hecho el 28/11/2026 con Phantom en el celular (orden pagada, con firma y cliente anónimo).
- [ ] **Regenerar `src/types/database.ts`** con `npx supabase gen types typescript --project-id <ref>` cuando el proyecto esté enlazado. Hoy está escrito a mano.

## Lógica de pagos

- [ ] **Reserva de stock**: el checkout comprueba el stock pero no lo reserva. Si dos compradores pagan la última unidad, se venden dos y el stock queda en 0. Opción: descontar al crear la orden y devolverlo si expira.
- [ ] **Órdenes abandonadas**: las órdenes `PENDING` nunca pasan a `FAILED`. Hace falta una expiración (p. ej. 30 min) que tenga en cuenta que un pago puede llegar tarde y debe poder confirmarse igual.
- [ ] **Cobro en SOL**: si `NEXT_PUBLIC_USDC_MINT` está vacío, el monto en USDC se cobra tal cual en SOL, sin convertir. Sirve solo para pruebas; en producción usar USDC o agregar conversión por precio.

## Tienda pública (Paso 4)

- [x] **Probar la tienda en un navegador**: hecho el 28/11/2026 (carrito, modal y pago real en Devnet).
- [ ] **404 real para tiendas inexistentes**: `/tienda/<slug-que-no-existe>` muestra "no encontrada" pero responde HTTP 200, porque `notFound()` se llama dentro del `<Suspense>` (streaming con `cacheComponents`). Opción: validar el slug antes del streaming o en `src/proxy.ts`.
- [ ] **Retomar el pago si se cierra el modal**: el pedido ya se guarda en `Mis pedidos` al crear la orden, así que no se pierde el enlace. Falta permitir retomar desde allí la confirmación y vaciar el carrito si el pago se confirma después de cerrar el modal.
- [x] **Página de inicio**: `/` ya es una portada mínima con acceso al panel (Paso 5).
- [x] **Directorio de tiendas**: `/tiendas` lista todas las tiendas con buscador.
- [ ] **Mejoras del directorio**: el buscador superior y el del directorio ya están sincronizados, pero filtra solo por nombre, en el navegador y sobre un máximo de 500 tiendas. Aparecen también tiendas sin productos o sin billetera (marcadas con "Aún no acepta pagos"). Más adelante: búsqueda en el servidor, paginación y categorías.

## Dashboard y asistente (Paso 5)

- [x] **Prueba real parcial del panel**: sesión existente, guardado de descripción, edición de producto con subida y retirada de imagen, guardado de la billetera actual y consulta de `/ventas` con Supabase real.
- [x] **Alta y borrado de producto de prueba**: creado `PRUEBA TEMPORAL VERTICE` a 0,10 SOL y stock 1, visible en el catálogo público; luego eliminado y comprobado que ya no aparece en el panel ni en la tienda.
- [x] **Registro/onboarding**: completado por el usuario; tras el alta, se comprobó que la sesión autenticada abre el panel del emprendedor.
- [ ] **Resto de flujos de edición del panel**: quedan por revisar.
- [ ] **Probar el asistente con una clave de IA real**: el cálculo de métricas se probó con datos falsos, pero no se llamó a Gemini ni a OpenAI. Comprobar que use las herramientas y no invente cifras.
- [ ] **Configurar Auth en Supabase**: en *Authentication → URL Configuration*, poner la *Site URL* (`http://localhost:3000` en desarrollo) y agregar `http://localhost:3000/auth/callback` a las *Redirect URLs*. Para desarrollo se puede desactivar *Confirm email*.
- [ ] **Costo del asistente**: `/api/chat` solo pide sesión; no limita cuántas preguntas hace cada usuario. Agregar un límite por usuario y día antes de producción.
- [ ] **Zona horaria de las métricas**: "hoy" y las fechas de `/ventas` usan UTC. Para un comercio en Argentina, por ejemplo, "hoy" empieza a las 21:00 del día anterior. Opción: guardar la zona horaria de la tienda.
- [ ] **Una tienda por usuario**: el MVP asume una sola tienda por dueño (toma la más antigua). El esquema permite varias.
- [x] **Imágenes de tienda y productos en Supabase Storage**: carga JPG, PNG o WebP de hasta 5 MB; bucket público y escritura/borrado restringidos por RLS al dueño de la tienda.
- [x] **Probar descripción e imagen de producto con Supabase real**: se guardó la descripción y se comprobó en el directorio; una imagen PNG de prueba se subió a Storage, se guardó en el producto y se vio en la tienda pública. Después se quitó y el producto volvió a quedar sin imagen.
- [x] **Comprobar portada actual**: la portada existente se carga desde Storage en el panel y en la vista pública del negocio.
- [ ] **Probar una nueva portada**: hacer la carga en una tienda de prueba o sin foto previa; no se reemplazó la portada actual porque contiene una foto personal del negocio.
- [ ] **Paginación de `/ventas`**: muestra las últimas 100 órdenes, sin filtros ni paginación.

## Pruebas automáticas (Fase 0)

- [x] **Vitest**: `npm test` ejecuta 35 pruebas unitarias (montos, hash, URL de Solana Pay, métricas y validaciones de formularios). El cliente de Supabase falso está en `src/test/fake-supabase.ts`.
- [ ] **Cargar la billetera de prueba de Devnet**: `npm run test:devnet` envía pagos reales y los verifica, pero el faucet automático de Devnet está deshabilitado (HTTP 410). Cargar SOL de prueba en la dirección que muestra la prueba (se guarda en `.devnet-payer.json`, ignorado por git) desde faucet.solana.com o desde Phantom en Devnet, y volver a ejecutar.
- [x] **Compra real con Phantom**: hecha el 28/11/2026 de punta a punta (checkout → "Pagar con mi wallet" → `/api/verify` → `/ventas`).
- [ ] **Pruebas de las rutas de API**: `/api/checkout` y `/api/verify` todavía no tienen pruebas automáticas.

## Estadísticas de ventas

- [x] **Nivel 1** en `/ventas`: filtro de 7, 30 o 90 días; ingresos, ventas, ticket promedio y conversión del checkout con su variación frente al período anterior; ingresos por día (por semana en 90 días); ventas por día de la semana y por hora; ranking de productos por ingresos; días de stock restantes y productos sin ventas.
- [x] **Probar el Nivel 1 con ventas reales**: el 28/11/2026 `/ventas` mostró 0.20 SOL, 2 ventas pagadas de 0.10 SOL, ticket promedio 0.10 SOL, 2/7 checkouts completados (29 %) y 1 unidad vendida de cada producto, coincidiendo con las compras reales de Devnet. La conversión puede cambiar mientras haya órdenes `PENDING` sin expiración.
- [x] **Nivel 2: clientes anónimos**: `orders.customer_ref` (HMAC por tienda, nunca la wallet), sección Clientes en `/ventas`, herramientas de Nex (`getCustomerSummary`, `getTopCustomers`, `getSalesPerformance`), aviso al comprador en el modal de pago, `npm run db:backfill-customers` y `npm run db:check`.
- [ ] **Verificar Nivel 2 en cada Supabase**: la versión vigente del esquema es v8 (ver Configuración); confirmar que `orders.customer_ref` esté aplicada y que `CUSTOMER_REF_SECRET` sea estable en cada entorno. `npm run db:check` valida el esquema y la clave.
- [x] **Probar el Nivel 2 con pagos reales**: el 28/11/2026, dos compras con la misma cuenta de Phantom quedaron con la misma huella (Cliente #6D82DE) y aparece como recurrente.
- [ ] **Zona horaria de "Cliente desde"**: la tabla de mejores clientes muestra esa fecha en UTC.
- [ ] **Nivel 3: reporte de ventas verificable**: PDF o CSV del período con el hash y la firma de cada venta, para bancos, inversores o contadores.
- [x] **Nex y las métricas del Nivel 1**: `getSalesPerformance` cubre la comparación entre períodos, la conversión y los días de stock.
- [ ] **Zona horaria (parcial)**: los gráficos ya usan la zona horaria del navegador, pero las fechas del historial de órdenes y el período "hoy" de Nex siguen en UTC.

## Pagos desde la wallet

- [x] **"Pagar con mi wallet"** (idea de `solana-foundation/templates/kit/nextjs`): el modal detecta las wallets del navegador y paga con la misma transacción que el QR (`src/lib/solana-pay-tx.ts`). Usa `@solana/react` 6.10 y `@wallet-standard/react`, porque `@solana/pay` exige `@solana/kit` v6. Se rehízo el 28/11/2026: la primera versión se perdió por no estar commiteada.
- [x] **Aviso y detección de pagos "sueltos"**: el modal advierte que no se pague desde "Enviar", y `/api/verify` detecta una transferencia del monto exacto a la tienda sin memo ni reference (`src/lib/solana-unlinked.ts`) y se lo explica al comprador. No confirma la orden: eso permitiría que cualquier pago del mismo monto cuente como venta.
- [x] **Quitado el enlace `solana:` del modal**: en las pruebas del 28/11/2026, Phantom en el celular lo abrió como un envío común (transacción legacy sin memo ni reference) y los pagos no se pudieron confirmar. En el celular, fuera de Phantom, se ofrece "Abrir la tienda en Phantom" (`phantom.app/ul/browse/…`). Confirmar con una prueba que esa era la causa.
- [x] **"Pagar con mi wallet" con Phantom real en SOL**: funciona desde el navegador de Phantom en el celular. La wallet solo firma y la página envía a Devnet, porque con firmar y enviar en la wallet el pago no llegaba a Devnet.
- [ ] **Probar "Pagar con mi wallet" en USDC y en la PC** (extensión de Phantom o Solflare).
- [ ] **Escanear el QR con Phantom**: falta comprobar si el escáner de Phantom respeta el memo y la reference. Si no lo hace, el QR solo sirve para wallets que sí los respeten.
- [ ] **Resolver pagos sueltos desde el panel**: hoy el comprador recibe el enlace para avisar a la tienda, pero el emprendedor no tiene cómo vincular esa transferencia a la orden. Se podría agregar en `/ventas`, marcándola como "confirmada manualmente" y no como verificada on-chain.
- [ ] **Wallet integrada de Phantom** (`community/phantom-embedded-react`): compradores sin wallet, con login de Google, Apple o email.

## Registro del comprador

- [x] **Comprobante público `/pedido/<id>`**: detalle del pedido, estado, hash y transacción; "Verificar en Solana" recalcula el hash en el navegador y lo comprueba on-chain; copiar enlace, imprimir o guardar PDF. No muestra el cliente anónimo y no se indexa. Probado con las compras reales del 28/11/2026.
- [x] **"Mis pedidos" en este dispositivo** (`/mis-pedidos`, `src/lib/my-orders.ts`): se guarda al crear la orden, solo en el navegador.
- [x] **"Mis compras" con la wallet** (`/mis-compras`, `/api/mis-compras`, `src/lib/purchases.ts`): el comprador firma un mensaje que vence a los 5 minutos y está atado al sitio; el servidor verifica la firma, calcula su huella en cada tienda y devuelve sus compras pagadas. La wallet no se guarda. Probado con la cuenta compradora real (2 compras).
- [ ] **Probar "Mis compras" firmando con Phantom real**: la firma se probó con claves generadas en las pruebas, no con la wallet.
- [ ] **Escala de "Mis compras"**: calcula una huella por tienda en cada consulta (bien hasta unos miles de tiendas). Con muchas más, conviene una huella global del comprador además de la de cada tienda.
- [ ] **Comprobante por email** (opcional): requiere pedir y guardar el email del comprador.
- [ ] **El enlace del comprobante da acceso al pedido**: cualquiera con el enlace lo ve. Es aceptable porque el ID es imposible de adivinar y no muestra datos personales, pero no es una autenticación.

## Seguridad

- [ ] **Límite de preguntas de Nex en memoria**: `checkRateLimit` (`src/lib/ai-privacy.ts`) guarda los contadores en la memoria del proceso. Sirve con un solo servidor, pero en Vercel u otro hosting con varias instancias cada una tiene su propio contador, y además se reinicia con cada despliegue, así que el límite real puede ser varias veces mayor. Opción: guardar los contadores en una tabla de Supabase (con una función que cuente y registre en un solo paso) o usar Upstash Redis.

- [ ] **Límite de pedidos en `/api/checkout`**: es público y sin rate limiting, así que se puede llenar la base de órdenes basura. Opción: límite por IP (p. ej. Upstash o una tabla en Supabase).

## Decisiones a confirmar

- [ ] **Versión de `@solana/pay`**: se usa la 1.x (basada en `@solana/kit`) en lugar del stack de `idea.md` (`@solana/web3.js` v1 + `bignumber.js` + `@solana/spl-memo`). Si se prefiere el stack original, habría que volver a la 0.2.x (discontinuada) y adaptar `src/lib/solana.ts`.
