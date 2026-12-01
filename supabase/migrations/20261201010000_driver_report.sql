-- Admin → Drivers → Report: each driver's work in a period (deliveries, cash, speed, ratings) and every delivery.
create or replace function public.driver_report(p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_staff() then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'drivers', coalesce((select jsonb_agg(x order by (x->>'delivered')::int desc, x->>'full_name') from (
      select jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'phone', p.phone,
        'delivered', (select count(*) from public.orders o where o.driver_id = p.id and o.status = 'delivered' and o.delivered_at >= p_from and o.delivered_at < p_to),
        'collected', (select coalesce(sum(o.collected_amount), 0) from public.orders o where o.collected_by = p.id and o.delivered_at >= p_from and o.delivered_at < p_to),
        'delivery_fees', (select coalesce(sum(o.delivery_fee), 0) from public.orders o where o.driver_id = p.id and o.status = 'delivered' and o.delivered_at >= p_from and o.delivered_at < p_to),
        'settled', (select coalesce(sum(s.amount), 0) from public.driver_settlements s where s.driver_id = p.id and s.created_at >= p_from and s.created_at < p_to),
        'cash_now', public.driver_cash(p.id),
        'avg_minutes', (select round(avg(extract(epoch from o.delivered_at - o.picked_up_at) / 60)) from public.orders o where o.driver_id = p.id and o.status = 'delivered' and o.picked_up_at is not null and o.delivered_at >= p_from and o.delivered_at < p_to),
        'rating_avg', (select round(avg((r.delivery_rating + r.trust_rating) / 2.0)::numeric, 1) from public.delivery_ratings r join public.orders o on o.id = r.order_id where r.driver_id = p.id and o.delivered_at >= p_from and o.delivered_at < p_to),
        'rating_count', (select count(*) from public.delivery_ratings r join public.orders o on o.id = r.order_id where r.driver_id = p.id and o.delivered_at >= p_from and o.delivered_at < p_to)) x
      from public.profiles p where p.role = 'driver') s), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(x order by x->>'delivered_at') from (
      select jsonb_build_object(
        'order_no', o.order_no, 'driver', d.full_name, 'customer', coalesce(o.delivery->>'name', c.full_name), 'city', coalesce(o.delivery->>'city', c.city),
        'total', o.total, 'delivery_fee', o.delivery_fee, 'collected', o.collected_amount,
        'accepted_at', o.driver_accepted_at, 'picked_up_at', o.picked_up_at, 'delivered_at', o.delivered_at,
        'minutes', case when o.picked_up_at is not null then round(extract(epoch from o.delivered_at - o.picked_up_at) / 60) end,
        'app', r.app_rating, 'delivery', r.delivery_rating, 'trust', r.trust_rating, 'comment', r.comment) x
      from public.orders o
      left join public.profiles d on d.id = o.driver_id
      left join public.profiles c on c.id = o.user_id
      left join public.delivery_ratings r on r.order_id = o.id
      where o.status = 'delivered' and o.driver_id is not null and o.delivered_at >= p_from and o.delivered_at < p_to
      limit 5000) s), '[]'::jsonb)
  );
end $$;
revoke all on function public.driver_report(timestamptz, timestamptz) from public, anon;
grant execute on function public.driver_report(timestamptz, timestamptz) to authenticated;
