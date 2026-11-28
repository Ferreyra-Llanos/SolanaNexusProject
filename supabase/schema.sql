-- =============================================================================
-- VERTICE - Esquema de base de datos (Supabase / PostgreSQL)
-- VERSIÓN 8
--
-- Ejecutar COMPLETO en: Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Es re-ejecutable: se puede correr cuantas veces haga falta, sobre una base
-- vacía o sobre una con datos, y deja todo en la última versión sin borrar nada.
-- Después de cada `git pull` que cambie este archivo, volver a ejecutarlo.
-- Para revisar si tu base está al día: npm run db:check
--
-- Novedades:
--   v8: stores.description (descripción pública del comercio, hasta 180 caracteres).
--   v7: bucket público vertice-store-media (JPG/PNG/WebP hasta 5 MiB) y
--       políticas de carga/borrado por dueño y carpeta de tienda.
--   v6: stores.cover_image_url (portada configurable de la tienda).
--   v5: orders.receipt_address y orders.receipt_signature (recibo on-chain del
--       programa emprendechain_receipts). Requiere RECEIPTS_PROGRAM_ID y
--       RECEIPTS_AUTHORITY_SECRET en .env.local para registrar recibos.
--   v4: orders.customer_ref (cliente anónimo) y mark_order_paid con p_customer_ref.
--       Requiere CUSTOMER_REF_SECRET en .env.local.
--   v3: privilegios de tabla (GRANT) para proyectos nuevos de Supabase.
--   v2: orders.recipient_address.
--   v1: tablas stores, products, orders, RLS y mark_order_paid.
--
-- REGLA para quien edite este archivo: todo cambio debe ser re-ejecutable
-- (IF NOT EXISTS, OR REPLACE, DROP ... IF EXISTS) y subir el número de versión.
-- =============================================================================

create extension if not exists "pgcrypto";  -- gen_random_uuid()

-- -----------------------------------------------------------------------------
-- Almacenamiento público de imágenes (lectura pública, escritura por dueño)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vertice-store-media',
  'vertice-store-media',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
set name = excluded.name,
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- -----------------------------------------------------------------------------
-- 1. stores
-- -----------------------------------------------------------------------------
create table if not exists public.stores (
  id              uuid primary key default gen_random_uuid(),
  owner_id        uuid not null references auth.users (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 120),
  slug            text not null unique
                  check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
  description     text,
  -- Dirección pública Solana (base58, 32-44 chars). Nullable hasta que el
  -- emprendedor la configure en el dashboard.
  wallet_address  text check (wallet_address is null or wallet_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  cover_image_url text,
  created_at      timestamptz not null default now(),
  constraint stores_description_length check (description is null or char_length(description) <= 180)
);

-- Migración v8: descripción corta y pública del negocio.
alter table public.stores add column if not exists description text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'stores_description_length') then
    alter table public.stores
      add constraint stores_description_length
      check (description is null or char_length(description) <= 180);
  end if;
end $$;

-- Migración v6: portada opcional para las tarjetas del directorio público.
alter table public.stores add column if not exists cover_image_url text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'stores_cover_image_url_http') then
    alter table public.stores
      add constraint stores_cover_image_url_http
      check (cover_image_url is null or cover_image_url ~* '^https?://');
  end if;
end $$;

create index if not exists stores_owner_id_idx on public.stores (owner_id);

-- -----------------------------------------------------------------------------
-- 2. products
-- -----------------------------------------------------------------------------
create table if not exists public.products (
  id           uuid primary key default gen_random_uuid(),
  store_id     uuid not null references public.stores (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 160),
  description  text,
  -- USDC tiene 6 decimales on-chain.
  price_usdc   numeric(18, 6) not null check (price_usdc > 0),
  stock        integer not null default 0 check (stock >= 0),
  image_url    text,
  created_at   timestamptz not null default now()
);

create index if not exists products_store_id_idx on public.products (store_id);

-- -----------------------------------------------------------------------------
-- 3. orders
-- -----------------------------------------------------------------------------
-- items (jsonb) se guarda como snapshot inmutable calculado en el servidor:
--   [{ "product_id": uuid, "name": text, "unit_price_usdc": "1.50", "quantity": 2 }]
create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  store_id       uuid not null references public.stores (id) on delete restrict,
  items          jsonb not null check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) > 0),
  total_usdc     numeric(18, 6) not null check (total_usdc > 0),
  status         text not null default 'PENDING' check (status in ('PENDING', 'PAID', 'FAILED')),
  reference_key  text not null unique check (reference_key ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  -- Wallet de la tienda en el momento del checkout. Se verifica contra esta y no
  -- contra stores.wallet_address, que el dueño puede cambiar después.
  recipient_address text not null check (recipient_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$'),
  order_hash     text not null check (order_hash ~ '^[0-9a-f]{64}$'),  -- SHA-256 hex
  tx_signature   text unique,
  -- Cliente anónimo: HMAC-SHA256(secreto, tienda + wallet) en hex. Nunca la wallet.
  -- Su validación de formato (orders_customer_ref_format) está en la migración v4.
  customer_ref   text,
  created_at     timestamptz not null default now(),
  paid_at        timestamptz,
  constraint orders_paid_has_signature
    check (status <> 'PAID' or (tx_signature is not null and paid_at is not null))
);

-- Migración por si ya ejecutaste una versión anterior de este script sin recipient_address.
alter table public.orders add column if not exists recipient_address text;
do $$
begin
  if not exists (select 1 from public.orders where recipient_address is null) then
    alter table public.orders alter column recipient_address set not null;
  end if;
end $$;

-- Migración v4: cliente anónimo para bases creadas con una versión anterior.
alter table public.orders add column if not exists customer_ref text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_customer_ref_format') then
    alter table public.orders
      add constraint orders_customer_ref_format
      check (customer_ref is null or customer_ref ~ '^[0-9a-f]{64}$');
  end if;
end $$;

create index if not exists orders_store_id_customer_ref_idx
  on public.orders (store_id, customer_ref) where customer_ref is not null;

-- Migración v5: recibo on-chain (programa Rust/Anchor emprendechain_receipts).
-- receipt_address: PDA ["receipt", order_hash] donde vive el recibo.
-- receipt_signature: transacción que lo registró (puede faltar si lo registró
-- otra llamada simultánea; la PDA alcanza para verificarlo).
alter table public.orders add column if not exists receipt_address text;
alter table public.orders add column if not exists receipt_signature text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'orders_receipt_address_format') then
    alter table public.orders
      add constraint orders_receipt_address_format
      check (receipt_address is null or receipt_address ~ '^[1-9A-HJ-NP-Za-km-z]{32,44}$');
  end if;
end $$;

create index if not exists orders_store_id_created_at_idx on public.orders (store_id, created_at desc);
create index if not exists orders_store_id_status_idx     on public.orders (store_id, status);

-- =============================================================================
-- Privilegios de tabla
-- =============================================================================
-- Los proyectos nuevos de Supabase no otorgan acceso automático a las tablas
-- creadas por SQL. Estos GRANT abren la puerta y las políticas RLS de abajo
-- deciden qué filas ve cada uno.
grant usage on schema public to anon, authenticated, service_role;

grant select                         on public.stores, public.products to anon;
grant select, insert, update, delete on public.stores, public.products to authenticated;
grant select                         on public.orders                  to authenticated;
grant select, insert, update, delete on public.stores, public.products, public.orders to service_role;
-- v5: algunos proyectos de Supabase dan acceso automático a tablas nuevas. Las
-- órdenes nunca deben ser accesibles sin sesión (además de RLS, sin privilegio).
revoke all on public.orders from anon;

-- =============================================================================
-- Row Level Security
-- =============================================================================
-- Modelo de acceso:
--   * anon/authenticated: pueden LEER tiendas y productos (catálogo público).
--   * owner (authenticated): CRUD sobre su tienda y sus productos; solo LECTURA de sus órdenes.
--   * service_role (solo servidor: /api/checkout, /api/verify): crea y actualiza órdenes.
--     service_role omite RLS, por eso no hay políticas de INSERT/UPDATE en orders.
alter table public.stores   enable row level security;
alter table public.products enable row level security;
alter table public.orders   enable row level security;

-- ---- stores ----
drop policy if exists "stores_public_read"  on public.stores;
drop policy if exists "stores_owner_insert" on public.stores;
drop policy if exists "stores_owner_update" on public.stores;
drop policy if exists "stores_owner_delete" on public.stores;

create policy "stores_public_read" on public.stores
  for select to anon, authenticated using (true);

create policy "stores_owner_insert" on public.stores
  for insert to authenticated with check ((select auth.uid()) = owner_id);

create policy "stores_owner_update" on public.stores
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "stores_owner_delete" on public.stores
  for delete to authenticated using ((select auth.uid()) = owner_id);

-- ---- products ----
drop policy if exists "products_public_read"  on public.products;
drop policy if exists "products_owner_insert" on public.products;
drop policy if exists "products_owner_update" on public.products;
drop policy if exists "products_owner_delete" on public.products;

create policy "products_public_read" on public.products
  for select to anon, authenticated using (true);

create policy "products_owner_insert" on public.products
  for insert to authenticated
  with check (exists (select 1 from public.stores s
                      where s.id = store_id and s.owner_id = (select auth.uid())));

create policy "products_owner_update" on public.products
  for update to authenticated
  using (exists (select 1 from public.stores s
                 where s.id = store_id and s.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.stores s
                      where s.id = store_id and s.owner_id = (select auth.uid())));

create policy "products_owner_delete" on public.products
  for delete to authenticated
  using (exists (select 1 from public.stores s
                 where s.id = store_id and s.owner_id = (select auth.uid())));

-- ---- orders ----
drop policy if exists "orders_owner_read" on public.orders;

create policy "orders_owner_read" on public.orders
  for select to authenticated
  using (exists (select 1 from public.stores s
                 where s.id = store_id and s.owner_id = (select auth.uid())));

-- ---- storage.objects: imágenes públicas, escritura limitada a su comercio ----
drop policy if exists "vertice_store_media_owner_insert" on storage.objects;
drop policy if exists "vertice_store_media_owner_update" on storage.objects;
drop policy if exists "vertice_store_media_owner_delete" on storage.objects;

create policy "vertice_store_media_owner_insert" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'vertice-store-media'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(storage.objects.name))[1]
        and s.owner_id = (select auth.uid())
    )
  );

create policy "vertice_store_media_owner_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'vertice-store-media'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(storage.objects.name))[1]
        and s.owner_id = (select auth.uid())
    )
  )
  with check (
    bucket_id = 'vertice-store-media'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(storage.objects.name))[1]
        and s.owner_id = (select auth.uid())
    )
  );

create policy "vertice_store_media_owner_delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'vertice-store-media'
    and exists (
      select 1 from public.stores s
      where s.id::text = (storage.foldername(storage.objects.name))[1]
        and s.owner_id = (select auth.uid())
    )
  );

-- =============================================================================
-- RPC: confirmar pago de forma atómica e idempotente
-- =============================================================================
-- La usa /api/verify (service_role) después de validar la transacción on-chain.
-- En una sola transacción: marca la orden PAID, guarda la firma y descuenta stock.
-- Si la orden ya estaba PAID, devuelve la fila sin volver a descontar stock
-- (el polling cada 3 s puede llamar varias veces).
-- p_customer_ref (v4): cliente anónimo; opcional, para no romper llamadas viejas.

-- v4 cambió los parámetros: se borra la versión de 2 parámetros para que no
-- convivan dos funciones con el mismo nombre.
drop function if exists public.mark_order_paid(uuid, text);

create or replace function public.mark_order_paid(
  p_order_id uuid,
  p_tx_signature text,
  p_customer_ref text default null
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_item  jsonb;
begin
  select * into v_order from public.orders where id = p_order_id for update;

  if not found then
    raise exception 'ORDER_NOT_FOUND' using errcode = 'P0002';
  end if;

  if v_order.status = 'PAID' then
    -- Idempotente: no vuelve a descontar stock. Solo completa el cliente si faltaba.
    if v_order.customer_ref is null and p_customer_ref is not null then
      update public.orders set customer_ref = p_customer_ref where id = p_order_id
      returning * into v_order;
    end if;
    return v_order;
  end if;

  if v_order.status <> 'PENDING' then
    raise exception 'ORDER_NOT_PENDING' using errcode = 'P0001';
  end if;

  -- El pago ya ocurrió on-chain: si el stock no alcanza se deja en 0 en lugar
  -- de fallar, para no perder el registro de un pago real.
  for v_item in select * from jsonb_array_elements(v_order.items) loop
    update public.products
       set stock = greatest(stock - (v_item ->> 'quantity')::int, 0)
     where id = (v_item ->> 'product_id')::uuid
       and store_id = v_order.store_id;
  end loop;

  update public.orders
     set status = 'PAID', tx_signature = p_tx_signature, paid_at = now(),
         customer_ref = coalesce(p_customer_ref, customer_ref)
   where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.mark_order_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mark_order_paid(uuid, text, text) to service_role;
