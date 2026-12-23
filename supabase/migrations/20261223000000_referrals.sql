-- Invite a friend: every member has a short code; a new member who joins with it is linked to the inviter.
-- When the new member's first order is delivered, both get the reward the admin set (Admin → Invite friends).

alter table public.shop_settings add column if not exists referral_enabled boolean not null default true;
alter table public.shop_settings add column if not exists referral_reward text not null default 'دیاری بانگهێشتی هاوڕێ'
  check (length(trim(referral_reward)) between 1 and 120);

alter table public.profiles add column if not exists referral_code text;
create unique index if not exists profiles_referral_code_key on public.profiles(referral_code);

create or replace function public.new_referral_code() returns text
language plpgsql volatile set search_path = public as $$
declare c text;
begin
  loop
    c := upper(substr(translate(md5(gen_random_uuid()::text), '01', ''), 1, 6));
    exit when length(c) = 6 and not exists (select 1 from public.profiles where referral_code = c);
  end loop;
  return c;
end $$;

-- every profile gets a code; members cannot change it
create or replace function public.profiles_referral_code() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.referral_code is null then new.referral_code := public.new_referral_code(); end if;
  elsif new.referral_code is distinct from old.referral_code and auth.uid() is not null and not public.is_admin() then
    new.referral_code := old.referral_code;
  end if;
  return new;
end $$;
drop trigger if exists profiles_referral_code on public.profiles;
create trigger profiles_referral_code before insert or update on public.profiles
  for each row execute function public.profiles_referral_code();
update public.profiles set referral_code = public.new_referral_code() where referral_code is null;

create table if not exists public.referrals (
  referred_id uuid primary key references public.profiles(id) on delete cascade,
  referrer_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  rewarded_at timestamptz,
  order_id uuid references public.orders(id) on delete set null,
  check (referred_id <> referrer_id)
);
create index if not exists referrals_referrer_idx on public.referrals(referrer_id);
create index if not exists referrals_order_idx on public.referrals(order_id);
alter table public.referrals enable row level security;
drop policy if exists "referrals: admin read" on public.referrals;
create policy "referrals: admin read" on public.referrals for select to authenticated using ((select public.is_admin()));
grant select on public.referrals to authenticated;
grant all on public.referrals to service_role;

-- a new member enters (or opens a link with) an inviter's code
create or replace function public.claim_referral(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare me public.profiles; inviter uuid;
begin
  select * into me from public.profiles where id = auth.uid();
  if not found then return 'not_signed_in'; end if;
  if not (select referral_enabled from public.shop_settings where id = 1) then return 'off'; end if;
  select id into inviter from public.profiles where referral_code = upper(trim(p_code)) and blocked_at is null;
  if inviter is null then return 'invalid'; end if;
  if inviter = me.id then return 'self'; end if;
  if exists (select 1 from public.referrals where referred_id = me.id) then return 'already'; end if;
  if me.role <> 'customer' or me.created_at < now() - interval '14 days'
     or exists (select 1 from public.orders where user_id = me.id and status = 'delivered') then return 'too_late'; end if;
  insert into public.referrals (referred_id, referrer_id) values (me.id, inviter);
  return 'ok';
end $$;
revoke all on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;

-- the member's own invite page: their code, the reward, who joined with it
create or replace function public.my_referrals() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'code', (select referral_code from public.profiles where id = (select auth.uid())),
    'enabled', s.referral_enabled,
    'reward', s.referral_reward,
    'invited_by', (select split_part(coalesce(nullif(trim(p.full_name), ''), '—'), ' ', 1)
                   from public.referrals r join public.profiles p on p.id = r.referrer_id where r.referred_id = (select auth.uid())),
    'can_claim', not exists (select 1 from public.referrals where referred_id = (select auth.uid()))
                 and exists (select 1 from public.profiles where id = (select auth.uid()) and role = 'customer' and created_at >= now() - interval '14 days')
                 and not exists (select 1 from public.orders where user_id = (select auth.uid()) and status = 'delivered'),
    'friends', coalesce((select jsonb_agg(jsonb_build_object(
        'name', split_part(coalesce(nullif(trim(p.full_name), ''), '—'), ' ', 1),
        'joined_at', r.created_at, 'rewarded', r.rewarded_at is not null) order by r.created_at desc)
      from public.referrals r join public.profiles p on p.id = r.referred_id where r.referrer_id = (select auth.uid())), '[]'::jsonb))
  from public.shop_settings s where s.id = 1
$$;
revoke all on function public.my_referrals() from public, anon;
grant execute on function public.my_referrals() to authenticated;

-- admin list
create or replace function public.admin_referrals() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(x order by x->>'created_at' desc) from (
    select jsonb_build_object('referred_id', r.referred_id, 'created_at', r.created_at, 'rewarded_at', r.rewarded_at,
      'referrer', jsonb_build_object('id', a.id, 'name', a.full_name, 'phone', a.phone),
      'referred', jsonb_build_object('id', b.id, 'name', b.full_name, 'phone', b.phone),
      'order_no', (select order_no from public.orders where id = r.order_id)) x
    from public.referrals r join public.profiles a on a.id = r.referrer_id join public.profiles b on b.id = r.referred_id
    order by r.created_at desc limit 500) s), '[]'::jsonb);
end $$;
revoke all on function public.admin_referrals() from public, anon;
grant execute on function public.admin_referrals() to authenticated;

-- first delivered order of an invited member → reward both
create or replace function public.referral_reward_on_delivery() returns trigger
language plpgsql security definer set search_path = public as $$
declare ref public.referrals; s public.shop_settings; who uuid;
begin
  if new.status <> 'delivered' or old.status = 'delivered' then return new; end if;
  select * into ref from public.referrals where referred_id = new.user_id and rewarded_at is null for update;
  if not found then return new; end if;
  select * into s from public.shop_settings where id = 1;
  if not s.referral_enabled then return new; end if;
  update public.referrals set rewarded_at = now(), order_id = new.id where referred_id = ref.referred_id;
  foreach who in array array[ref.referrer_id, ref.referred_id] loop
    insert into public.rewards (user_id, title, body)
    values (who, s.referral_reward,
      case when who = ref.referrer_id then 'سوپاس بۆ بانگهێشتکردنی هاوڕێکەت! یەکەم داواکاریی هاوڕێکەت گەیەندرا.'
           else 'بەخێربێیت بۆ ساناد! یەکەم داواکارییەکەت گەیەندرا.' end);
    insert into public.notifications (title, body, link, target_user)
    values ('🎁 ' || s.referral_reward, 'دیارییەکی نوێت هەیە لە بەشی خەڵاتەکان.', '/account/rewards', who);
  end loop;
  return new;
end $$;
drop trigger if exists orders_referral_reward on public.orders;
create trigger orders_referral_reward after update of status on public.orders
  for each row execute function public.referral_reward_on_delivery();
