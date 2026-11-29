-- The driver picked the order up at the warehouse and starts the delivery himself → on the way
-- (staff can still confirm the handover from the order page; either way the customer then sees the driver live).
create or replace function public.driver_start_delivery(p_order uuid) returns public.orders
language plpgsql security definer set search_path = public as $$
declare v public.orders;
begin
  if not public.is_driver() then raise exception 'not_driver'; end if;
  update public.orders set status = 'on_the_way', picked_up_at = now()
   where id = p_order and status = 'ready' and driver_id = auth.uid() returning * into v;
  if not found then raise exception 'not_allowed'; end if;
  return v;
end $$;
revoke all on function public.driver_start_delivery(uuid) from public, anon;
grant execute on function public.driver_start_delivery(uuid) to authenticated;
