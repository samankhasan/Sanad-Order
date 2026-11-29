-- Cash a driver collected stays his even if staff later cancel or change the order (it went negative before).
alter table public.orders add column if not exists collected_by uuid;
update public.orders o set collected_by = coalesce(o.driver_id,
  (select (a.changes->'driver_id'->>0)::uuid from public.audit_log a where a.entity = 'orders' and a.entity_id = o.id::text and a.changes->'driver_id'->>0 is not null order by a.at desc limit 1))
 where o.collected_amount is not null and o.collected_by is null;

create or replace function public.driver_complete(p_order uuid, p_amount numeric) returns public.orders
language plpgsql security definer set search_path = public as $$
declare v public.orders;
begin
  if p_amount is null or p_amount < 0 or p_amount > 1000000000 then raise exception 'bad_amount'; end if;
  update public.orders set status = 'delivered', delivered_at = now(), collected_amount = p_amount, collected_by = auth.uid(),
         payment_status = case when p_amount > 0 then 'paid' else payment_status end,
         paid_at = case when p_amount > 0 and payment_status <> 'paid' then now() else paid_at end
   where id = p_order and status in ('ready', 'on_the_way') and driver_id = auth.uid() and public.is_driver() returning * into v;
  if not found then raise exception 'not_allowed'; end if;
  return v;
end $$;

create or replace function public.driver_cash(p_driver uuid) returns numeric
language plpgsql stable security definer set search_path = public as $$
begin
  if p_driver is distinct from auth.uid() and not public.is_staff() then raise exception 'forbidden'; end if;
  return coalesce((select sum(collected_amount) from public.orders where collected_by = p_driver), 0)
       - coalesce((select sum(amount) from public.driver_settlements where driver_id = p_driver), 0);
end $$;

-- a delivered order keeps its driver (history, ratings); only undelivered orders are freed when moved back
create or replace function public.orders_ready_stamp() returns trigger language plpgsql as $$
begin
  if new.status = 'ready' and old.status is distinct from 'ready' then new.ready_at := now(); end if;
  if new.status in ('pending', 'confirmed', 'preparing', 'cancelled') and old.status <> 'delivered'
     and old.driver_id is not null and new.driver_id is not distinct from old.driver_id then
    new.driver_id := null; new.driver_accepted_at := null;
  end if;
  if new.status = 'on_the_way' and old.status is distinct from 'on_the_way' and new.picked_up_at is null then new.picked_up_at := now(); end if;
  if new.status = 'delivered' and old.status is distinct from 'delivered' and new.delivered_at is null then new.delivered_at := now(); end if;
  return new;
end $$;

-- admin overview: totals from collected_by; "push" = the driver has a device registered for notifications
create or replace function public.admin_drivers() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  return coalesce((select jsonb_agg(x order by (x->>'cash')::numeric desc, x->>'full_name') from (
    select jsonb_build_object(
      'id', p.id, 'full_name', p.full_name, 'phone', p.phone, 'avatar_url', p.avatar_url, 'online', p.driver_online, 'blocked', p.blocked_at is not null,
      'cash', public.driver_cash(p.id),
      'collected_total', (select coalesce(sum(collected_amount), 0) from public.orders where collected_by = p.id),
      'settled_total', (select coalesce(sum(amount), 0) from public.driver_settlements where driver_id = p.id),
      'delivered', (select count(*) from public.orders where driver_id = p.id and status = 'delivered'),
      'delivered_today', (select count(*) from public.orders where driver_id = p.id and status = 'delivered' and delivered_at >= date_trunc('day', now() at time zone 'Asia/Baghdad') at time zone 'Asia/Baghdad'),
      'active', (select count(*) from public.orders where driver_id = p.id and status in ('ready', 'on_the_way')),
      'avg_minutes', (select round(avg(extract(epoch from delivered_at - picked_up_at) / 60)) from public.orders where driver_id = p.id and status = 'delivered' and picked_up_at is not null and delivered_at is not null),
      'rating_avg', (select round(avg((delivery_rating + trust_rating) / 2.0)::numeric, 1) from public.delivery_ratings where driver_id = p.id),
      'rating_count', (select count(*) from public.delivery_ratings where driver_id = p.id),
      'last_seen', (select updated_at from public.driver_locations where driver_id = p.id),
      'last_settled', (select max(created_at) from public.driver_settlements where driver_id = p.id),
      'push', exists (select 1 from public.push_tokens t where t.user_id = p.id)) x
    from public.profiles p where p.role = 'driver') s), '[]'::jsonb);
end $$;
