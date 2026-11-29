-- =============================================================================
-- VERTICE - Esquema de base de datos (Supabase / PostgreSQL)
-- VERSIÓN 9
--
-- Ejecutar COMPLETO en: Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Es re-ejecutable: se puede correr cuantas veces haga falta, sobre una base
-- vacía o sobre una con datos, y deja todo en la última versión sin borrar nada.
-- Después de cada `git pull` que cambie este archivo, volver a ejecutarlo.
-- Para revisar si tu base está al día: npm run db:check
--
-- Novedades:
--   v9: reserva de stock al crear órdenes, expiración recuperable y rate limits compartidos.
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
  expires_at     timestamptz,
  stock_reserved boolean not null default false,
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
alter table public.orders add column if not exists expires_at timestamptz;
alter table public.orders add column if not exists stock_reserved boolean not null default false;
update public.orders
   set expires_at = created_at + interval '30 minutes'
 where expires_at is null and status = 'PENDING';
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
create index if not exists orders_pending_expiry_idx
  on public.orders (expires_at) where status = 'PENDING' and stock_reserved;

-- Rate limit compartido entre instancias. Solo se almacenan HMACs de usuario/IP.
create table if not exists public.api_rate_limits (
  bucket text not null check (bucket in ('owner', 'public', 'purchases', 'checkout')),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (bucket, key_hash)
);
create index if not exists api_rate_limits_window_idx on public.api_rate_limits (window_started_at);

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
grant select, insert, update, delete on public.api_rate_limits to service_role;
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
alter table public.api_rate_limits enable row level security;
revoke all on public.api_rate_limits from public, anon, authenticated;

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
-- En una sola transacción marca PAID y guarda la firma. El stock ya se reservó
-- en checkout; órdenes antiguas o expiradas aún lo descuentan al confirmarse.
-- Si la orden ya estaba PAID, devuelve la fila sin volver a descontar stock
-- (el polling cada 3 s puede llamar varias veces).
-- p_customer_ref (v4): cliente anónimo; opcional, para no romper llamadas viejas.

-- v9: reserva el stock y crea el snapshot de la orden en una sola transacción.
create or replace function public.create_checkout_order(
  p_order_id uuid,
  p_store_id uuid,
  p_items jsonb,
  p_total_usdc numeric,
  p_reference_key text,
  p_recipient_address text,
  p_order_hash text,
  p_expires_in_seconds integer default 1800
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store public.stores;
  v_product public.products;
  v_item jsonb;
  v_quantity integer;
  v_total numeric(18, 6) := 0;
  v_order public.orders;
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'CHECKOUT_ITEMS_INVALID' using errcode = 'P0001';
  end if;
  if p_expires_in_seconds < 60 or p_expires_in_seconds > 3600 then
    raise exception 'CHECKOUT_EXPIRY_INVALID' using errcode = 'P0001';
  end if;
  if (select count(*) from jsonb_array_elements(p_items)) <>
     (select count(distinct value ->> 'product_id') from jsonb_array_elements(p_items)) then
    raise exception 'CHECKOUT_DUPLICATE_PRODUCT' using errcode = 'P0001';
  end if;

  select * into v_store from public.stores where id = p_store_id for share;
  if not found then raise exception 'STORE_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_store.wallet_address is distinct from p_recipient_address then
    raise exception 'STORE_WALLET_CHANGED' using errcode = 'P0001';
  end if;

  -- Bloquea los productos siempre en el mismo orden para evitar carreras y deadlocks.
  perform p.id
    from public.products p
   where p.store_id = p_store_id
     and p.id in (select (value ->> 'product_id')::uuid from jsonb_array_elements(p_items))
   order by p.id
   for update;

  for v_item in
    select value from jsonb_array_elements(p_items) order by value ->> 'product_id'
  loop
    v_quantity := (v_item ->> 'quantity')::integer;
    if v_quantity < 1 or v_quantity > 100 then
      raise exception 'QUANTITY_INVALID' using errcode = 'P0001';
    end if;

    select * into v_product
      from public.products
     where id = (v_item ->> 'product_id')::uuid and store_id = p_store_id
     for update;
    if not found then raise exception 'PRODUCT_NOT_FOUND' using errcode = 'P0002'; end if;
    if v_product.name is distinct from (v_item ->> 'name')
       or v_product.price_usdc is distinct from (v_item ->> 'unit_price_usdc')::numeric then
      raise exception 'PRODUCT_CHANGED' using errcode = 'P0001';
    end if;
    if v_product.stock < v_quantity then
      raise exception 'OUT_OF_STOCK' using errcode = 'P0001';
    end if;

    update public.products set stock = stock - v_quantity where id = v_product.id;
    v_total := v_total + v_product.price_usdc * v_quantity;
  end loop;

  if v_total is distinct from p_total_usdc::numeric(18, 6) then
    raise exception 'CHECKOUT_TOTAL_MISMATCH' using errcode = 'P0001';
  end if;

  insert into public.orders (
    id, store_id, items, total_usdc, status, reference_key, recipient_address,
    order_hash, expires_at, stock_reserved
  ) values (
    p_order_id, p_store_id, p_items, v_total, 'PENDING', p_reference_key,
    p_recipient_address, p_order_hash, now() + make_interval(secs => p_expires_in_seconds), true
  ) returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.create_checkout_order(uuid, uuid, jsonb, numeric, text, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.create_checkout_order(uuid, uuid, jsonb, numeric, text, text, text, integer)
  to service_role;

-- Devuelve el stock de órdenes vencidas y marca FAILED. Una orden pagada tarde
-- todavía puede verificarse en cadena y pasar a PAID sin descontar stock otra vez.
create or replace function public.expire_pending_orders(p_order_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_item jsonb;
  v_count integer := 0;
begin
  for v_order in
    select * from public.orders
     where status = 'PENDING'
       and expires_at <= now()
       and (p_order_id is null or id = p_order_id)
     order by expires_at
     limit 1000
     for update skip locked
  loop
    if v_order.stock_reserved then
      for v_item in select * from jsonb_array_elements(v_order.items) loop
        update public.products
           set stock = stock + (v_item ->> 'quantity')::integer
         where id = (v_item ->> 'product_id')::uuid
           and store_id = v_order.store_id;
      end loop;
    end if;
    update public.orders set status = 'FAILED', stock_reserved = false where id = v_order.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.expire_pending_orders(uuid) from public, anon, authenticated;
grant execute on function public.expire_pending_orders(uuid) to service_role;

-- Límite de solicitudes compartido. La aplicación manda un HMAC, nunca el IP/email.
create or replace function public.consume_rate_limit(
  p_bucket text,
  p_key_hash text,
  p_limit integer,
  p_window_seconds integer
)
returns table(allowed boolean, retry_after_sec integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.api_rate_limits;
  v_now timestamptz := clock_timestamp();
begin
  if p_bucket not in ('owner', 'public', 'purchases', 'checkout')
     or p_key_hash !~ '^[0-9a-f]{64}$'
     or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'RATE_LIMIT_ARGUMENTS_INVALID' using errcode = 'P0001';
  end if;

  insert into public.api_rate_limits(bucket, key_hash, window_started_at, hits)
  values (p_bucket, p_key_hash, v_now, 1)
  on conflict (bucket, key_hash) do update
    set window_started_at = case
          when public.api_rate_limits.window_started_at <= v_now - make_interval(secs => p_window_seconds)
          then v_now else public.api_rate_limits.window_started_at end,
        hits = case
          when public.api_rate_limits.window_started_at <= v_now - make_interval(secs => p_window_seconds)
          then 1 else least(public.api_rate_limits.hits + 1, p_limit + 1) end
  returning * into v_row;

  if random() < 0.01 then
    delete from public.api_rate_limits
     where ctid in (
       select ctid from public.api_rate_limits
        where window_started_at < v_now - interval '1 day'
        order by window_started_at limit 500
     );
  end if;

  return query select
    v_row.hits <= p_limit,
    greatest(0, ceil(extract(epoch from (v_row.window_started_at + make_interval(secs => p_window_seconds) - v_now)))::integer);
end;
$$;

revoke all on function public.consume_rate_limit(text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, text, integer, integer) to service_role;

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

  if v_order.status not in ('PENDING', 'FAILED') then
    raise exception 'ORDER_NOT_PENDING' using errcode = 'P0001';
  end if;

  -- Una orden nueva ya redujo el stock al reservarlo. Una orden anterior a v9
  -- o un pago tardío puede no tener reserva; el pago real se conserva y el stock
  -- se mantiene en cero si la reserva vencida ya se liberó.
  if not v_order.stock_reserved then
    for v_item in select * from jsonb_array_elements(v_order.items) loop
      update public.products
         set stock = greatest(stock - (v_item ->> 'quantity')::int, 0)
       where id = (v_item ->> 'product_id')::uuid
         and store_id = v_order.store_id;
    end loop;
  end if;

  update public.orders
     set status = 'PAID', tx_signature = p_tx_signature, paid_at = now(),
         customer_ref = coalesce(p_customer_ref, customer_ref), stock_reserved = false
   where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

revoke all on function public.mark_order_paid(uuid, text, text) from public, anon, authenticated;
grant execute on function public.mark_order_paid(uuid, text, text) to service_role;
