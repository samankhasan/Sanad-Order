-- Delivery flow, as the owner wants it:
--  1. Staff press "preparing" → every driver on duty hears the alert; the order shows in their waiting list.
--  2. A driver goes to the warehouse and accepts there → the order is his and becomes "ready for delivery";
--     from now on the customer sees the driver on the map and the driver sees the customer on his map.
--  3. When the driver leaves the warehouse (≈400 m) the order turns "on the way" by itself.
--  4. At the customer he records the cash and finishes → delivered.

-- drivers see orders being prepared or ready that nobody took yet, plus their own
drop policy if exists "orders: drivers" on public.orders;
create policy "orders: drivers" on public.orders for select to authenticated
  using (public.is_driver() and (driver_id = auth.uid() or (status in ('preparing', 'ready') and driver_id is null)));

-- accept at the warehouse = picked up → ready for delivery
create or replace function public.driver_accept(p_order uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare v public.orders;
begin
  if not public.is_driver() then raise exception 'not_driver'; end if;
  update public.orders set driver_id = auth.uid(), driver_accepted_at = now(), picked_up_at = now(), status = 'ready'
   where id = p_order and status in ('preparing', 'ready') and driver_id is null returning * into v;
  if not found then raise exception 'already_taken'; end if;
  return v;
end $$;

-- the driver can finish from "ready" too (if the automatic "on the way" did not happen, e.g. no GPS)
create or replace function public.driver_complete(p_order uuid, p_amount numeric) returns public.orders
language plpgsql security definer set search_path = public as $$
declare v public.orders;
begin
  if p_amount is null or p_amount < 0 or p_amount > 1000000000 then raise exception 'bad_amount'; end if;
  update public.orders set status = 'delivered', delivered_at = now(), collected_amount = p_amount,
         payment_status = case when p_amount > 0 then 'paid' else payment_status end,
         paid_at = case when p_amount > 0 and payment_status <> 'paid' then now() else paid_at end
   where id = p_order and status in ('ready', 'on_the_way') and driver_id = auth.uid() and public.is_driver() returning * into v;
  if not found then raise exception 'not_allowed'; end if;
  return v;
end $$;

-- location ping; leaving the warehouse with an accepted order turns it "on the way"
create or replace function public.driver_ping(p_lat double precision, p_lng double precision, p_accuracy real default null, p_heading real default null, p_speed real default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_km double precision;
begin
  if not public.is_driver() then raise exception 'not_driver'; end if;
  insert into public.driver_locations (driver_id, lat, lng, accuracy, heading, speed, updated_at)
  values (auth.uid(), p_lat, p_lng, p_accuracy, p_heading, p_speed, now())
  on conflict (driver_id) do update set lat = excluded.lat, lng = excluded.lng, accuracy = excluded.accuracy,
    heading = excluded.heading, speed = excluded.speed, updated_at = now();
  -- distance to the Sanad warehouse (36.154933, 43.985534)
  v_km := 6371 * 2 * asin(sqrt(power(sin(radians(p_lat - 36.15493298484225) / 2), 2)
          + cos(radians(36.15493298484225)) * cos(radians(p_lat)) * power(sin(radians(p_lng - 43.985534158661416) / 2), 2)));
  if v_km > 0.4 then
    update public.orders set status = 'on_the_way' where driver_id = auth.uid() and status = 'ready';
  end if;
end $$;

-- the customer sees the driver from "ready" (picked up) on
create or replace function public.order_driver(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare o public.orders; d public.profiles; loc public.driver_locations;
begin
  select * into o from public.orders where id = p_order;
  if not found or o.driver_id is null then return null; end if;
  if not (o.user_id = auth.uid() or o.driver_id = auth.uid() or public.is_staff()) then return null; end if;
  select * into d from public.profiles where id = o.driver_id;
  if o.status in ('ready', 'on_the_way') or public.is_staff() then select * into loc from public.driver_locations where driver_id = o.driver_id; end if;
  return jsonb_build_object('id', d.id, 'full_name', d.full_name, 'phone', d.phone, 'avatar_url', d.avatar_url,
    'rating_avg', (select round(avg((delivery_rating + trust_rating) / 2.0)::numeric, 1) from public.delivery_ratings where driver_id = d.id),
    'rating_count', (select count(*) from public.delivery_ratings where driver_id = d.id),
    'location', case when loc.driver_id is not null then jsonb_build_object('lat', loc.lat, 'lng', loc.lng, 'heading', loc.heading, 'updated_at', loc.updated_at) end);
end $$;

-- driver board: waiting = preparing or ready without a driver
create or replace function public.driver_board() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if not public.is_driver() then raise exception 'not_driver'; end if;
  return jsonb_build_object(
    'available', coalesce((select jsonb_agg(x order by x->>'ready_at') from (
       select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status, 'total', o.total, 'items_count', o.items_count,
              'ready_at', coalesce(o.ready_at, o.updated_at),
              'payment_method', o.payment_method, 'payment_status', o.payment_status,
              'city', coalesce(o.delivery->>'city', p.city), 'area', o.delivery->>'details',
              'lat', o.delivery->'lat', 'lng', o.delivery->'lng') x
       from public.orders o join public.profiles p on p.id = o.user_id
       where o.status in ('preparing', 'ready') and o.driver_id is null) s), '[]'::jsonb),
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
