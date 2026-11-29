-- VERTICE v9 incremental migration (from schema v8). Safe to re-run.
-- Adds atomic stock reservations, order expiry, and shared persistent rate limits.
begin;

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

create index if not exists orders_pending_expiry_idx
  on public.orders (expires_at) where status = 'PENDING' and stock_reserved;

create table if not exists public.api_rate_limits (
  bucket text not null check (bucket in ('owner', 'public', 'purchases', 'checkout')),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  hits integer not null check (hits > 0),
  primary key (bucket, key_hash)
);
create index if not exists api_rate_limits_window_idx on public.api_rate_limits (window_started_at);

-- =============================================================================

grant select, insert, update, delete on public.api_rate_limits to service_role;

alter table public.api_rate_limits enable row level security;
revoke all on public.api_rate_limits from public, anon, authenticated;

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

commit;
