-- A second foreign key from orders to profiles made every "orders → profiles(...)" embed ambiguous
-- ("more than one relationship was found"). Keep driver_id without a foreign key; clear it when a driver is deleted.
alter table public.orders drop constraint if exists orders_driver_id_fkey;
create or replace function public.profiles_clear_driver() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.orders set driver_id = null where driver_id = old.id;
  return old;
end $$;
drop trigger if exists profiles_clear_driver on public.profiles;
create trigger profiles_clear_driver before delete on public.profiles for each row execute function public.profiles_clear_driver();
