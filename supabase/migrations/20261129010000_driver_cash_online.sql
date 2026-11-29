-- Drivers, part 2
--  • on / off duty: a driver decides whether they take orders (only drivers on duty are notified)
--  • cash: what each driver collected and has not yet handed to the company; admins record the handover
--    (settle_driver) and the driver's balance goes back to zero
--  • admin overview of every driver (cash on hand, deliveries, speed, rating) and a detail view

alter table public.profiles add column if not exists driver_online boolean not null default true;

create or replace function public.driver_set_online(p_online boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_driver() then raise exception 'not_driver'; end if;
  update public.profiles set driver_online = p_online where id = auth.uid();
  return p_online;
end $$;

create table if not exists public.driver_settlements (
  id bigint generated always as identity primary key,
  driver_id uuid not null,
  amount numeric(14,2) not null check (amount > 0),
  note text check (note is null or length(note) <= 300),
  received_by uuid,
  created_at timestamptz not null default now()
);
create index if not exists driver_settlements_driver_idx on public.driver_settlements(driver_id, created_at desc);
alter table public.driver_settlements enable row level security;
drop policy if exists "driver_settlements: read" on public.driver_settlements;
create policy "driver_settlements: read" on public.driver_settlements for select to authenticated
  using (driver_id = auth.uid() or public.is_admin());
grant select on public.driver_settlements to authenticated;
grant all on public.driver_settlements to service_role;

-- money a driver holds right now = everything collected − everything handed over
create or replace function public.driver_cash(p_driver uuid) returns numeric
language plpgsql stable security definer set search_path = public as $$
begin
  if p_driver is distinct from auth.uid() and not public.is_staff() then raise exception 'forbidden'; end if;
  return coalesce((select sum(collected_amount) from public.orders where driver_id = p_driver and status = 'delivered'), 0)
       - coalesce((select sum(amount) from public.driver_settlements where driver_id = p_driver), 0);
end $$;

-- admin: the driver handed the cash to the company
create or replace function public.settle_driver(p_driver uuid, p_amount numeric, p_note text default null) returns numeric
language plpgsql security definer set search_path = public as $$
declare v_cash numeric;
begin
  if not public.is_admin() then raise exception 'forbidden'; end if;
  v_cash := public.driver_cash(p_driver);
  if p_amount is null or p_amount <= 0 or p_amount > v_cash then raise exception 'bad_amount'; end if;
  insert into public.driver_settlements (driver_id, amount, note, received_by) values (p_driver, p_amount, nullif(trim(p_note), ''), auth.uid());
  insert into public.audit_log (actor, action, entity, entity_id, label, changes)
  values (auth.uid(), 'settle', 'driver', p_driver::text, (select full_name from public.profiles where id = p_driver),
          jsonb_build_object('cash', jsonb_build_array(v_cash, v_cash - p_amount)));
  return v_cash - p_amount;
end $$;

-- admin: every driver at a glance
create or replace function public.admin_drivers() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(x order by (x->>'cash')::numeric desc, x->>'full_name') from (
    select jsonb_build_object(
      'id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'avatar_url', p.avatar_url, 'online', p.driver_online, 'blocked', p.blocked_at is not null,
      'cash', public.driver_cash(p.id),
      'collected_total', (select coalesce(sum(collected_amount), 0) from public.orders where driver_id = p.id and status = 'delivered'),
      'settled_total', (select coalesce(sum(amount), 0) from public.driver_settlements where driver_id = p.id),
      'delivered', (select count(*) from public.orders where driver_id = p.id and status = 'delivered'),
      'delivered_today', (select count(*) from public.orders where driver_id = p.id and status = 'delivered' and delivered_at >= date_trunc('day', now() at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad'),
      'active', (select count(*) from public.orders where driver_id = p.id and status in ('ready', 'on_the_way')),
      'avg_minutes', (select round(avg(extract(epoch from delivered_at - picked_up_at) / 60)) from public.orders where driver_id = p.id and status = 'delivered' and picked_up_at is not null and delivered_at is not null),
      'rating_avg', (select round(avg((delivery_rating + trust_rating) / 2.0)::numeric, 1) from public.delivery_ratings where driver_id = p.id),
      'rating_count', (select count(*) from public.delivery_ratings where driver_id = p.id),
      'last_seen', (select updated_at from public.driver_locations where driver_id = p.id),
      'last_settled', (select max(created_at) from public.driver_settlements where driver_id = p.id)) x
    from public.profiles p where p.role = 'driver') s), '[]'::jsonb);
end $$;

-- admin: one driver's deliveries, cash handovers and ratings
create or replace function public.admin_driver_detail(p_driver uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(x) from (
      select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status, 'total', o.total, 'collected', o.collected_amount,
        'accepted_at', o.driver_accepted_at, 'picked_up_at', o.picked_up_at, 'delivered_at', o.delivered_at,
        'customer', coalesce(o.delivery->>'name', c.full_name), 'city', coalesce(o.delivery->>'city', c.city),
        'rating', (select jsonb_build_object('app', r.app_rating, 'delivery', r.delivery_rating, 'trust', r.trust_rating, 'comment', r.comment) from public.delivery_ratings r where r.order_id = o.id)) x
      from public.orders o left join public.profiles c on c.id = o.user_id
      where o.driver_id = p_driver order by coalesce(o.delivered_at, o.driver_accepted_at) desc nulls last limit 100) s), '[]'::jsonb),
    'settlements', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'amount', s.amount, 'note', s.note, 'created_at', s.created_at, 'by', a.full_name) order by s.created_at desc)
      from public.driver_settlements s left join public.profiles a on a.id = s.received_by where s.driver_id = p_driver), '[]'::jsonb)
  );
end $$;

-- the driver screen also shows on/off duty and the cash the driver holds
create or replace function public.driver_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_driver() then raise exception 'not_driver'; end if;
  return jsonb_build_object('online', (select driver_online from public.profiles where id = auth.uid()), 'cash', public.driver_cash(auth.uid()));
end $$;

do $$
declare f text;
begin
  foreach f in array array['driver_set_online(boolean)', 'driver_cash(uuid)', 'settle_driver(uuid, numeric, text)', 'admin_drivers()', 'admin_driver_detail(uuid)', 'driver_status()']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
