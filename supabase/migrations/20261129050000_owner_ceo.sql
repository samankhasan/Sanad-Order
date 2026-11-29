-- Owner (CEO): one account the other admins can never demote, block, delete or take over.
-- Only a database migration can name the owner; the app shows them as "Owner · CEO".
alter table public.profiles add column if not exists is_owner boolean not null default false;
create unique index if not exists profiles_one_owner on public.profiles (is_owner) where is_owner;

create or replace function public.profiles_protect_owner() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_db boolean := current_user in ('postgres', 'supabase_admin');
begin
  if tg_op = 'DELETE' then
    if old.is_owner and not v_db then raise exception 'owner_protected'; end if;
    return old;
  end if;
  if new.is_owner is distinct from old.is_owner and not v_db then raise exception 'owner_protected'; end if;
  if old.is_owner and not v_db and (new.role is distinct from 'admin' or new.blocked_at is not null) then
    raise exception 'owner_protected';
  end if;
  return new;
end $$;
drop trigger if exists profiles_protect_owner on public.profiles;
create trigger profiles_protect_owner before update or delete on public.profiles
  for each row execute function public.profiles_protect_owner();

-- the owner: SAMAN
update public.profiles set is_owner = true, role = 'admin', blocked_at = null
 where id = '6ab5b757-7a5c-404e-ac3b-c9da535e3cd2';
