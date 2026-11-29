# Pendientes de VERTICE

Cosas que quedaron para después de cada paso del MVP. `[ ]` indica una verificación con contexto faltante o una decisión; las decisiones están agrupadas al final.

## Verificación de código y base (28/11/2026)

- [x] `npm run build`: compilación de producción completada; incluye `/api/ventas/export`.
- [x] `npm run lint`, `npx tsc --noEmit` y `npm test`: sin errores; 83 pruebas en 14 archivos.
- [x] `npm run db:check`: esquema remoto v9, políticas y funciones requeridas comprobados; no expone valores secretos.
- [x] `git diff --check`: sin errores de whitespace (Git solo informa normalización LF/CRLF).

## Configuración y pruebas

- [ ] **Completar configuración de `.env.local`**: Supabase y `CUSTOMER_REF_SECRET` validados; falta `GOOGLE_GENERATIVE_AI_API_KEY` para Nex. El programa de recibos sigue siendo opcional.
- [x] **Aplicar migración v9 en Supabase**: ejecutada en el proyecto conectado; `db:check` confirmó columnas, tabla, funciones, catálogo y permisos correctos (28/11/2026).
- [x] **Probar el flujo completo en Devnet**: hecho el 28/11/2026 con Phantom en el celular (orden pagada, con firma y cliente anónimo).
- [ ] **Regenerar `src/types/database.ts`**: hoy está escrito a mano; el CLI de Supabase no está instalado y no hay configuración local de proyecto (`.temp/project-ref` o `supabase/config.toml`). Requiere enlazar el proyecto con credenciales.

## Lógica de pagos

- [x] **Reserva de stock**: `create_checkout_order` bloquea productos y reserva stock en una transacción; aplicar esquema v9 en Supabase.
- [x] **Expiración de órdenes**: reserva de 30 minutos, devolución del stock al vencer y verificación de pagos tardíos. Checkout y `/api/verify` ejecutan la limpieza.

## Tienda pública (Paso 4)

- [x] **Probar la tienda en un navegador**: hecho el 28/11/2026 (carrito, modal y pago real en Devnet).
- [x] **404 real para tiendas inexistentes**: se valida el slug y se llama `notFound()` antes del límite de streaming; comprobado con una petición HTTP al servidor Next (404).
- [x] **Retomar el pago si se cierra el modal**: desde `/pedido/<id>` se puede reabrir el pago antes de vencer y comprobar un pago tardío después.
- [x] **Página de inicio**: `/` ya es una portada mínima con acceso al panel (Paso 5).
- [x] **Directorio de tiendas**: `/tiendas` lista todas las tiendas con buscador.
- [x] **Directorio: búsqueda y paginación**: consulta en servidor por nombre o slug, 24 tiendas por página y navegación que conserva la búsqueda.

## Dashboard y asistente (Paso 5)

- [x] **Prueba real parcial del panel**: sesión existente, guardado de descripción, edición de producto con subida y retirada de imagen, guardado de la billetera actual y consulta de `/ventas` con Supabase real.
- [x] **Alta y borrado de producto de prueba**: creado `PRUEBA TEMPORAL VERTICE` a 0,10 SOL y stock 1, visible en el catálogo público; luego eliminado y comprobado que ya no aparece en el panel ni en la tienda.
- [x] **Registro/onboarding**: completado por el usuario; tras el alta, se comprobó que la sesión autenticada abre el panel del emprendedor.
- [ ] **Resto de flujos de edición del panel**: revisar con una pasada completa de la cuenta real; la sesión del navegador no estuvo disponible en esta revisión.
- [ ] **Probar Nex con proveedor real**: falta configurar una clave válida del proveedor de IA y revisar que las respuestas de métricas coincidan con los datos.
- [x] **Configurar Auth en Supabase (desarrollo)**: verificado el 28/11/2026 en *Authentication → URL Configuration*: *Site URL* `http://localhost:3000` y *Redirect URL* `http://localhost:3000/auth/callback`. Falta definir y agregar el dominio cuando se elija el hosting de producción.
- [x] **Límite del asistente**: `/api/chat` tiene límite persistente por usuario; esquema v9 aplicado y comprobado.
- [x] **Imágenes de tienda y productos en Supabase Storage**: carga JPG, PNG o WebP de hasta 5 MB; bucket público y escritura/borrado restringidos por RLS al dueño de la tienda.
- [x] **Probar descripción e imagen de producto con Supabase real**: se guardó la descripción y se comprobó en el directorio; una imagen PNG de prueba se subió a Storage, se guardó en el producto y se vio en la tienda pública. Después se quitó y el producto volvió a quedar sin imagen.
- [x] **Comprobar portada actual**: la portada existente se carga desde Storage en el panel y en la vista pública del negocio.
- [ ] **Probar una nueva portada**: hacer la carga en una tienda de prueba o sin foto previa; no se reemplazó la portada actual porque contiene una foto personal del negocio y no hay una tienda de prueba configurada.
- [x] **Paginación de `/ventas`**: historial en bloques de 25 con total y navegación.

## Pruebas automáticas (Fase 0)

- [x] **Vitest**: 83 pruebas unitarias en 14 archivos; incluye validación de `/api/checkout`, rate limit, expiración de `/api/verify` y exportación de ventas CSV.
- [ ] **Cargar la billetera de prueba de Devnet**: `npm run test:devnet` envía pagos reales y los verifica, pero el faucet automático de Devnet está deshabilitado (HTTP 410). Cargar SOL de prueba en la dirección que muestra la prueba (se guarda en `.devnet-payer.json`, ignorado por git) desde faucet.solana.com o desde Phantom en Devnet, y volver a ejecutar.
- [x] **Compra real con Phantom**: hecha el 28/11/2026 de punta a punta (checkout → "Pagar con mi wallet" → `/api/verify` → `/ventas`).
- [x] **Pruebas de API**: `/api/checkout` valida entrada y límite persistente; `/api/verify` valida ID y expiración de orden.

## Estadísticas de ventas

- [x] **Nivel 1** en `/ventas`: filtro de 7, 30 o 90 días; ingresos, ventas, ticket promedio y conversión del checkout con su variación frente al período anterior; ingresos por día (por semana en 90 días); ventas por día de la semana y por hora; ranking de productos por ingresos; días de stock restantes y productos sin ventas.
- [x] **Probar el Nivel 1 con ventas reales**: el 28/11/2026 `/ventas` mostró 0.20 SOL, 2 ventas pagadas de 0.10 SOL, ticket promedio 0.10 SOL, 2/7 checkouts completados (29 %) y 1 unidad vendida de cada producto, coincidiendo con las compras reales de Devnet. La conversión puede cambiar mientras haya órdenes `PENDING` sin expiración.
- [x] **Nivel 2: clientes anónimos**: `orders.customer_ref` (HMAC por tienda, nunca la wallet), sección Clientes en `/ventas`, herramientas de Nex (`getCustomerSummary`, `getTopCustomers`, `getSalesPerformance`), aviso al comprador en el modal de pago, `npm run db:backfill-customers` y `npm run db:check`.
- [x] **Verificar Nivel 2 en Supabase**: el proyecto conectado valida `orders.customer_ref` y `CUSTOMER_REF_SECRET` con `db:check`; repetir si se agrega otro entorno.
- [x] **Probar el Nivel 2 con pagos reales**: el 28/11/2026, dos compras con la misma cuenta de Phantom quedaron con la misma huella (Cliente #6D82DE) y aparece como recurrente.
- [x] **Nivel 3: reporte de ventas verificable**: CSV descargable del período con hash SHA-256, firma, link al explorador y recibos on-chain opcionales; con límite de 20.000 ventas por archivo.
- [x] **Nex y las métricas del Nivel 1**: `getSalesPerformance` cubre la comparación entre períodos, la conversión y los días de stock.

## Pagos desde la wallet

- [x] **"Pagar con mi wallet"** (idea de `solana-foundation/templates/kit/nextjs`): el modal detecta las wallets del navegador y paga con la misma transacción que el QR (`src/lib/solana-pay-tx.ts`). Usa `@solana/react` 6.10 y `@wallet-standard/react`, porque `@solana/pay` exige `@solana/kit` v6. Se rehízo el 28/11/2026: la primera versión se perdió por no estar commiteada.
- [x] **Aviso y detección de pagos "sueltos"**: el modal advierte que no se pague desde "Enviar", y `/api/verify` detecta una transferencia del monto exacto a la tienda sin memo ni reference (`src/lib/solana-unlinked.ts`) y se lo explica al comprador. No confirma la orden: eso permitiría que cualquier pago del mismo monto cuente como venta.
- [x] **Quitado el enlace `solana:` del modal**: en las pruebas del 28/11/2026, Phantom en el celular lo abrió como un envío común (transacción legacy sin memo ni reference) y los pagos no se pudieron confirmar. En el celular, fuera de Phantom, se ofrece "Abrir la tienda en Phantom" (`phantom.app/ul/browse/…`). La causa observada aún requiere repetirse con el escáner de Phantom.
- [x] **"Pagar con mi wallet" con Phantom real en SOL**: funciona desde el navegador de Phantom en el celular. La wallet solo firma y la página envía a Devnet, porque con firmar y enviar en la wallet el pago no llegaba a Devnet.
- [ ] **Probar "Pagar con mi wallet" en USDC y en la PC** (extensión de Phantom o Solflare).
- [ ] **Escanear el QR con Phantom**: falta una prueba desde el escáner de una wallet real para comprobar si respeta el memo y la reference.

## Registro del comprador

- [x] **Comprobante público `/pedido/<id>`**: detalle del pedido, estado, hash y transacción; "Verificar en Solana" recalcula el hash en el navegador y lo comprueba on-chain; copiar enlace, imprimir o guardar PDF. No muestra el cliente anónimo y no se indexa. Probado con las compras reales del 28/11/2026.
- [x] **"Mis pedidos" en este dispositivo** (`/mis-pedidos`, `src/lib/my-orders.ts`): se guarda al crear la orden, solo en el navegador.
- [x] **"Mis compras" con la wallet** (`/mis-compras`, `/api/mis-compras`, `src/lib/purchases.ts`): el comprador firma un mensaje que vence a los 5 minutos y está atado al sitio; el servidor verifica la firma, calcula su huella en cada tienda y devuelve sus compras pagadas. La wallet no se guarda. Probado con la cuenta compradora real (2 compras).
- [ ] **Probar "Mis compras" firmando con Phantom real**: la firma se probó con claves generadas en las pruebas, no con la wallet.
- [x] **Escala de "Mis compras"**: revisado; el cálculo actual es adecuado para el tamaño esperado del MVP. Posponer la huella global hasta que el directorio se acerque a miles de tiendas.

## Seguridad

- [x] **Límite de Nex compartido**: `/api/nex` y `/api/chat` usan `api_rate_limits` con función atómica; esquema v9 aplicado y comprobado.

- [x] **Límites de checkout y Mis compras**: controles persistentes por IP en Supabase; esquema v9 aplicado y comprobado.

## Decisiones a confirmar

- [x] **Versión de `@solana/pay`**: se conserva 1.x, integrada con `@solana/kit` v6; no volver a 0.2.x.
- [ ] **Moneda de producción**: elegir USDC obligatorio o conversión de precios a SOL.
- [ ] **Directorio**: elegir categorías y si una tienda puede tener varias etiquetas.
- [ ] **Zona horaria**: elegir zona fija para VERTICE o configuración por comercio; afecta métricas, historial y fechas de clientes.
- [ ] **Cuentas de comercio**: elegir una tienda por usuario o selector para varios comercios.
- [ ] **Pagos sueltos**: decidir si el comercio puede registrar manualmente una transferencia, diferenciándola de la verificación on-chain.
- [ ] **Wallet integrada**: decidir si incorporar Phantom Embedded Wallet y acceso social.
- [ ] **Email del comprador**: decidir si solicitarlo y almacenarlo para comprobantes.
- [ ] **Privacidad del comprobante**: confirmar si el enlace no autenticado al pedido es aceptable; solo se muestra información no personal y el ID es difícil de adivinar.
- [ ] **Pagos tardíos**: confirmar la política cuando un pago válido llega tras expirar y liberar stock; hoy se registra el pago y el comercio resuelve manualmente la disponibilidad.
- [ ] **Despliegue**: elegir proveedor y dominio de producción; habilitar el cron de limpieza y agregar el dominio a Supabase Auth.
