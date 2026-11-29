-- delivery_ratings linked orders and profiles, so the API saw a second orders↔profiles path through it.
-- Keep its user_id / driver_id as plain columns; clean them up when a member is deleted.
alter table public.delivery_ratings drop constraint if exists delivery_ratings_user_id_fkey;
alter table public.delivery_ratings drop constraint if exists delivery_ratings_driver_id_fkey;
create or replace function public.profiles_clear_driver() returns trigger language plpgsql security definer set search_path = public as $$
begin
  update public.orders set driver_id = null where driver_id = old.id;
  update public.delivery_ratings set driver_id = null where driver_id = old.id;
  delete from public.delivery_ratings where user_id = old.id;
  return old;
end $$;
notify pgrst, 'reload schema';
