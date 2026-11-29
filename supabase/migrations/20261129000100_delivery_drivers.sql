-- Delivery drivers
--  1. Staff set an order to "ready" → every driver gets a push.
--  2. The first driver to accept gets it (driver_accept); staff see who is coming.
--  3. When the driver picks it up, staff confirm the handover (confirm_pickup) → "on the way".
--  4. While on the way the driver's phone shares its location (driver_ping); the customer and staff see it on a map.
--  5. At the customer the driver enters the money received and finishes (driver_complete) → "delivered".
--  6. The customer rates the app, the delivery and the driver's honesty (rate_delivery).

create or replace function public.is_driver() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'driver' and blocked_at is null)
$$;
grant execute on function public.is_driver() to authenticated;

alter table public.orders
  add column if not exists driver_id uuid references public.profiles(id) on delete set null,
  add column if not exists ready_at timestamptz,
  add column if not exists driver_accepted_at timestamptz,
  add column if not exists picked_up_at timestamptz,
  add column if not exists delivered_at timestamptz,
  add column if not exists collected_amount numeric(14,2) check (collected_amount is null or collected_amount >= 0);
create index if not exists orders_driver_idx on public.orders(driver_id, status);
create index if not exists orders_ready_idx on public.orders(status) where driver_id is null;

-- drivers see the orders waiting for a driver and their own deliveries (also needed for live updates)
drop policy if exists "orders: drivers" on public.orders;
create policy "orders: drivers" on public.orders for select to authenticated
  using (public.is_driver() and (driver_id = auth.uid() or (status = 'ready' and driver_id is null)));
drop policy if exists "order_items: driver" on public.order_items;
create policy "order_items: driver" on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_items.order_id and o.driver_id = auth.uid()));

-- the moment an order becomes "ready" (whoever sets it)
create or replace function public.orders_ready_stamp() returns trigger language plpgsql as $$
begin
  if new.status = 'ready' and old.status is distinct from 'ready' then new.ready_at := now(); end if;
  -- moving an order back before "ready" (or cancelling it) frees the driver
  if new.status in ('pending', 'confirmed', 'preparing', 'cancelled') and old.driver_id is not null and new.driver_id is not distinct from old.driver_id then
    new.driver_id := null; new.driver_accepted_at := null;
  end if;
  if new.status = 'on_the_way' and old.status is distinct from 'on_the_way' and new.picked_up_at is null then new.picked_up_at := now(); end if;
  if new.status = 'delivered' and old.status is distinct from 'delivered' and new.delivered_at is null then new.delivered_at := now(); end if;
  return new;
end $$;
drop trigger if exists orders_ready_stamp on public.orders;
create trigger orders_ready_stamp before update of status on public.orders for each row execute function public.orders_ready_stamp();

-- live location of each driver (one row per driver)
create table if not exists public.driver_locations (
  driver_id uuid primary key references public.profiles(id) on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  accuracy real,
  heading real,
  speed real,
  updated_at timestamptz not null default now()
);
alter table public.driver_locations enable row level security;
drop policy if exists "driver_locations: read" on public.driver_locations;
create policy "driver_locations: read" on public.driver_locations for select to authenticated
  using (driver_id = auth.uid() or public.is_staff());
grant select on public.driver_locations to authenticated;
grant all on public.driver_locations to service_role;

create or replace function public.driver_ping(p_lat double precision, p_lng double precision, p_accuracy real default null, p_heading real default null, p_speed real default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_driver() then raise exception 'not_driver'; end if;
  insert into public.driver_locations (driver_id, lat, lng, accuracy, heading, speed, updated_at)
  values (auth.uid(), p_lat, p_lng, p_accuracy, p_heading, p_speed, now())
  on conflict (driver_id) do update set lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy,
    heading = excluded.heading, speed = excluded.speed, updated_at = now();
end $$;

-- first come, first served
create or replace function public.driver_accept(p_order uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare v public.orders;
begin
  if not public.is_driver() then raise exception 'not_driver'; end if;
  update public.orders set driver_id = auth.uid(), driver_accepted_at = now()
   where id = p_order and status = 'ready' and driver_id is null returning * into v;
  if not found then raise exception 'already_taken'; end if;
  return v;
end $$;

-- the driver changes their mind before picking it up → back to all drivers
create or replace function public.driver_release(p_order uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare v public.orders;
begin
  update public.orders set driver_id = null, driver_accepted_at = null
   where id = p_order and status = 'ready' and (driver_id = auth.uid() or public.is_staff()) returning * into v;
  if not found then raise exception 'not_allowed'; end if;
  return v;
end $$;

-- staff hand the order to the driver who came → on the way
create or replace function public.confirm_pickup(p_order uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare v public.orders;
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  update public.orders set status = 'on_the_way', picked_up_at = now()
   where id = p_order and status = 'ready' and driver_id is not null returning * into v;
  if not found then raise exception 'no_driver'; end if;
  return v;
end $$;

-- at the customer: money received → delivered (paid if anything was collected)
create or replace function public.driver_complete(p_order uuid, p_amount numeric) returns public.orders
language plpgsql security definer set search_path = public as $$
declare v public.orders;
begin
  if p_amount is null or p_amount < 0 or p_amount > 1000000000 then raise exception 'bad_amount'; end if;
  update public.orders set status = 'delivered', delivered_at = now(), collected_amount = p_amount,
         payment_status = case when p_amount > 0 then 'paid' else payment_status end,
         paid_at = case when p_amount > 0 and payment_status <> 'paid' then now() else paid_at end
   where id = p_order and status = 'on_the_way' and driver_id = auth.uid() and public.is_driver() returning * into v;
  if not found then raise exception 'not_allowed'; end if;
  return v;
end $$;

-- everything the driver screen needs, in one call: waiting orders, mine, and the last 50 delivered
create or replace function public.driver_board() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not public.is_driver() then raise exception 'not_driver'; end if;
  return jsonb_build_object(
    'available', coalesce((select jsonb_agg(x order by x->>'ready_at') from (
       select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'total', o.total, 'items_count', o.items_count, 'ready_at', o.ready_at,
              'payment_method', o.payment_method, 'payment_status', o.payment_status,
              'city', coalesce(o.delivery->>'city', p.city), 'area', o.delivery->>'details',
              'lat', o.delivery->'lat', 'lng', o.delivery->'lng') x
       from public.orders o join public.profiles p on p.id = o.user_id
       where o.status = 'ready' and o.driver_id is null) s), '[]'::jsonb),
    'mine', coalesce((select jsonb_agg(x order by x->>'driver_accepted_at') from (
       select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status, 'total', o.total, 'items_count', o.items_count,
              'payment_method', o.payment_method, 'payment_status', o.payment_status, 'note', o.note,
              'driver_accepted_at', o.driver_accepted_at, 'picked_up_at', o.picked_up_at,
              'name', coalesce(o.delivery->>'name', p.full_name), 'phone', coalesce(o.delivery->>'phone', p.phone),
              'city', coalesce(o.delivery->>'city', p.city), 'details', coalesce(o.delivery->>'details', p.address),
              'label', o.delivery->>'label', 'lat', o.delivery->'lat', 'lng', o.delivery->'lng',
              'items', (select coalesce(jsonb_agg(jsonb_build_object('name', i.product_name, 'size', i.size, 'qty', i.quantity)), '[]'::jsonb) from public.order_items i where i.order_id = o.id)) x
       from public.orders o join public.profiles p on p.id = o.user_id
       where o.driver_id = me and o.status in ('ready', 'on_the_way')) s), '[]'::jsonb),
    'done', coalesce((select jsonb_agg(x order by x->>'delivered_at' desc) from (
       select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'total', o.total, 'collected', o.collected_amount, 'delivered_at', o.delivered_at,
              'city', coalesce(o.delivery->>'city', p.city), 'name', coalesce(o.delivery->>'name', p.full_name),
              'rating', (select jsonb_build_object('delivery', r.delivery_rating, 'trust', r.trust_rating, 'comment', r.comment) from public.delivery_ratings r where r.order_id = o.id)) x
       from public.orders o join public.profiles p on p.id = o.user_id
       where o.driver_id = me and o.status = 'delivered' order by o.delivered_at desc limit 50) s), '[]'::jsonb)
  );
end $$;

-- ratings after delivery: the app, the delivery process and the driver's honesty (1–5) + an optional comment
create table if not exists public.delivery_ratings (
  order_id uuid primary key references public.orders(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  driver_id uuid references public.profiles(id) on delete set null,
  app_rating smallint not null check (app_rating between 1 and 5),
  delivery_rating smallint not null check (delivery_rating between 1 and 5),
  trust_rating smallint not null check (trust_rating between 1 and 5),
  comment text check (comment is null or length(comment) <= 1000),
  created_at timestamptz not null default now()
);
create index if not exists delivery_ratings_driver_idx on public.delivery_ratings(driver_id);
alter table public.delivery_ratings enable row level security;
drop policy if exists "delivery_ratings: read" on public.delivery_ratings;
create policy "delivery_ratings: read" on public.delivery_ratings for select to authenticated
  using (user_id = auth.uid() or driver_id = auth.uid() or public.is_staff());
grant select on public.delivery_ratings to authenticated;
grant all on public.delivery_ratings to service_role;

create or replace function public.rate_delivery(p_order uuid, p_app int, p_delivery int, p_trust int, p_comment text default null)
returns public.delivery_ratings language plpgsql security definer set search_path = public as $$
declare o public.orders; r public.delivery_ratings;
begin
  select * into o from public.orders where id = p_order and user_id = auth.uid() and status = 'delivered';
  if not found then raise exception 'not_allowed'; end if;
  insert into public.delivery_ratings (order_id, user_id, driver_id, app_rating, delivery_rating, trust_rating, comment)
  values (p_order, auth.uid(), o.driver_id, p_app, p_delivery, p_trust, nullif(trim(p_comment), ''))
  on conflict (order_id) do update set app_rating = excluded.app_rating, delivery_rating = excluded.delivery_rating,
    trust_rating = excluded.trust_rating, comment = excluded.comment, created_at = now()
  returning * into r;
  return r;
end $$;

-- who is bringing my order: driver name, phone, picture, rating, and (while on the way) where they are
create or replace function public.order_driver(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.orders; d public.profiles; loc public.driver_locations;
begin
  select * into o from public.orders where id = p_order;
  if not found or o.driver_id is null then return null; end if;
  if not (o.user_id = auth.uid() or o.driver_id = auth.uid() or public.is_staff()) then return null; end if;
  select * into d from public.profiles where id = o.driver_id;
  if o.status = 'on_the_way' or public.is_staff() then select * into loc from public.driver_locations where driver_id = o.driver_id; end if;
  return jsonb_build_object('id', d.id, 'full_name', d.full_name, 'phone', d.phone, 'avatar_url', d.avatar_url,
    'rating_avg', (select round(avg((delivery_rating + trust_rating) / 2.0)::numeric, 1) from public.delivery_ratings where driver_id = d.id),
    'rating_count', (select count(*) from public.delivery_ratings where driver_id = d.id),
    'location', case when loc.driver_id is not null then jsonb_build_object('lat', loc.lat, 'lng', loc.lng, 'heading', loc.heading, 'updated_at', loc.updated_at) end);
end $$;

do $$
declare f text;
begin
  foreach f in array array['driver_ping(double precision, double precision, real, real, real)', 'driver_accept(uuid)', 'driver_release(uuid)',
    'confirm_pickup(uuid)', 'driver_complete(uuid, numeric)', 'driver_board()', 'rate_delivery(uuid, int, int, int, text)', 'order_driver(uuid)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- activity log: also record what drivers do to orders
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_actor uuid := auth.uid(); o jsonb; n jsonb; d jsonb := '{}'::jsonb; k text; r jsonb;
begin
  if v_actor is null or not (public.is_staff() or (public.is_driver() and tg_table_name = 'orders')) then return coalesce(new, old); end if;
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k not in ('updated_at', 'rating_avg', 'rating_count', 'sort_order', 'notifications_seen_at', 'lang', 'push_sent', 'push_failed', 'seen_at', 'replied_at', 'replied_by', 'paid_at',
                   'ready_at', 'driver_accepted_at', 'picked_up_at', 'delivered_at')
         and (o -> k) is distinct from (n -> k) then
        d := d || jsonb_build_object(k, jsonb_build_array(
          case when length((o -> k)::text) > 300 then to_jsonb(left(o ->> k, 280) || '…') else o -> k end,
          case when length((n -> k)::text) > 300 then to_jsonb(left(n ->> k, 280) || '…') else n -> k end));
      end if;
    end loop;
    if d = '{}'::jsonb then return new; end if;
  end if;
  r := coalesce(n, o);
  insert into public.audit_log (actor, action, entity, entity_id, label, changes)
  values (v_actor, lower(tg_op), tg_table_name, coalesce(r ->> 'id', r ->> 'code', r ->> 'slot'),
          left(coalesce(r ->> 'name', r ->> 'name_ku', r ->> 'title', r ->> 'full_name', '#' || (r ->> 'order_no'), r ->> 'comment', r ->> 'body'), 160),
          case when tg_op = 'UPDATE' then d end);
  return coalesce(new, old);
end $$;
