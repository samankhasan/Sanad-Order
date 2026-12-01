-- Wholesale (shop-owner) prices.
-- • profiles.price_tier: 'retail' | 'wholesale' — only admins change it (members can update their own profile otherwise)
-- • product_wholesale: a per-product shop price (readable only by staff and wholesale members)
-- • shop_settings: default % off for products without a shop price, and an optional minimum order (0 = off)
-- • wholesale_requests: "I'm a shop owner" form → admins approve / reject
-- • place_order charges the shop price to wholesale members

alter table public.profiles add column if not exists price_tier text not null default 'retail' check (price_tier in ('retail','wholesale'));
alter table public.orders add column if not exists price_tier text not null default 'retail';

create or replace function public.protect_price_tier() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.price_tier is distinct from old.price_tier and auth.uid() is not null and not public.is_admin() then
    new.price_tier := old.price_tier;
  end if;
  return new;
end $$;
drop trigger if exists profiles_protect_price_tier on public.profiles;
create trigger profiles_protect_price_tier before update on public.profiles
  for each row execute function public.protect_price_tier();

create or replace function public.is_wholesale() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and price_tier = 'wholesale' and blocked_at is null)
$$;
grant execute on function public.is_wholesale() to authenticated;

-- shop price per product
create table if not exists public.product_wholesale (
  product_id uuid primary key references public.products(id) on delete cascade,
  price numeric(14,2) not null check (price >= 0),
  updated_at timestamptz not null default now()
);
alter table public.product_wholesale enable row level security;
create policy "wholesale prices: staff or wholesale read" on public.product_wholesale for select to authenticated
  using (public.is_staff() or public.is_wholesale());
create policy "wholesale prices: admin write" on public.product_wholesale for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.product_wholesale to authenticated;
grant all on public.product_wholesale to service_role;

-- single-row settings
create table if not exists public.shop_settings (
  id int primary key default 1 check (id = 1),
  wholesale_discount_pct numeric(5,2) not null default 5 check (wholesale_discount_pct between 0 and 90),
  wholesale_min_order numeric(14,2) not null default 0 check (wholesale_min_order >= 0),
  updated_at timestamptz not null default now()
);
insert into public.shop_settings (id) values (1) on conflict do nothing;
alter table public.shop_settings enable row level security;
create policy "shop settings: read" on public.shop_settings for select to authenticated using (true);
create policy "shop settings: admin update" on public.shop_settings for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select, update on public.shop_settings to authenticated;
grant all on public.shop_settings to service_role;

-- "I'm a shop owner" requests
create table if not exists public.wholesale_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  shop_name text not null check (length(trim(shop_name)) between 2 and 120),
  city text,
  note text check (note is null or length(note) <= 500),
  photo_url text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists wholesale_requests_user_idx on public.wholesale_requests(user_id);
create unique index if not exists wholesale_requests_one_pending on public.wholesale_requests(user_id) where status = 'pending';
alter table public.wholesale_requests enable row level security;
create policy "wholesale requests: read own or staff" on public.wholesale_requests for select to authenticated
  using (user_id = (select auth.uid()) or public.is_staff());
create policy "wholesale requests: add own" on public.wholesale_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending' and decided_by is null);
grant select, insert on public.wholesale_requests to authenticated;
grant all on public.wholesale_requests to service_role;

-- a new request → in-app notification (with push) for every admin
create or replace function public.notify_wholesale_request() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text;
begin
  select coalesce(full_name, '') into v_name from public.profiles where id = new.user_id;
  insert into public.notifications (title, body, link, target_user)
  select case p.lang when 'ar' then '🏪 طلب سعر الجملة' when 'en' then '🏪 Wholesale request' else '🏪 داوای نرخی جوملە' end,
         left(new.shop_name || coalesce(' · ' || nullif(v_name, ''), '') || coalesce(' · ' || new.city, ''), 1000),
         '/admin/wholesale', p.id
  from public.profiles p where p.role = 'admin' and p.blocked_at is null;
  return new;
end $$;
drop trigger if exists wholesale_requests_notify on public.wholesale_requests;
create trigger wholesale_requests_notify after insert on public.wholesale_requests
  for each row execute function public.notify_wholesale_request();

-- admin decides a request: sets the member's tier and tells them
create or replace function public.decide_wholesale(p_request uuid, p_approve boolean)
returns public.wholesale_requests language plpgsql security definer set search_path = public as $$
declare r public.wholesale_requests; v_lang text;
begin
  if not public.is_admin() then raise exception 'not_allowed'; end if;
  update public.wholesale_requests set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now()
   where id = p_request and status = 'pending' returning * into r;
  if not found then raise exception 'request_not_found'; end if;
  if p_approve then update public.profiles set price_tier = 'wholesale' where id = r.user_id; end if;
  select lang into v_lang from public.profiles where id = r.user_id;
  insert into public.notifications (title, body, link, target_user, created_by) values (
    case when p_approve then case v_lang when 'ar' then '🏪 تمت الموافقة! أسعار الجملة مفعّلة' when 'en' then '🏪 Approved! Wholesale prices are on' else '🏪 پەسەند کرا! نرخی جوملە چالاکە' end
         else case v_lang when 'ar' then 'طلب سعر الجملة' when 'en' then 'Wholesale request' else 'داوای نرخی جوملە' end end,
    case when p_approve then case v_lang when 'ar' then 'من الآن ترى أسعار المحلات في المنتجات.' when 'en' then 'From now on you see shop prices on our products.' else 'لە ئێستاوە نرخی دووکان لە بەرهەمەکان دەبینیت.' end
         else case v_lang when 'ar' then 'لم تتم الموافقة على طلبك حالياً. للمزيد تواصل معنا.' when 'en' then 'Your request was not approved for now. Contact us for details.' else 'داواکارییەکەت ئێستا پەسەند نەکرا. بۆ زانیاری زیاتر پەیوەندیمان پێوە بکە.' end end,
    '/', r.user_id, auth.uid());
  return r;
end $$;
revoke all on function public.decide_wholesale(uuid, boolean) from public, anon;
grant execute on function public.decide_wholesale(uuid, boolean) to authenticated;

-- place_order: same as before + wholesale prices for shop-owner members
create or replace function public.place_order(p_items jsonb, p_note text default null, p_payment text default 'cash', p_address uuid default null)
returns public.orders language plpgsql security definer set search_path = public as $$
declare
  v_order public.orders;
  v_item jsonb;
  v_prod public.products;
  v_qty int;
  v_total numeric(14,2) := 0;
  v_count int := 0;
  v_pay text := coalesce(nullif(trim(p_payment), ''), 'cash');
  v_addr public.user_addresses;
  v_delivery jsonb;
  v_city text;
  v_quote jsonb;
  v_tier text;
  v_pct numeric;
  v_min numeric;
  v_price numeric(14,2);
  v_ws_total numeric(14,2) := 0;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and blocked_at is not null) then raise exception 'account_blocked'; end if;
  if p_items is null or jsonb_array_length(p_items) = 0 then raise exception 'empty_cart'; end if;
  if not exists (select 1 from public.payment_methods where code = v_pay and is_enabled) then raise exception 'payment_unavailable'; end if;
  if p_address is not null then
    select * into v_addr from public.user_addresses where id = p_address and user_id = auth.uid();
    if not found then raise exception 'address_not_found'; end if;
    v_delivery := jsonb_build_object('label', v_addr.label, 'name', v_addr.contact_name, 'phone', v_addr.phone, 'city', v_addr.city,
                                     'details', v_addr.details, 'lat', v_addr.lat, 'lng', v_addr.lng);
    v_city := v_addr.city;
  else
    select city into v_city from public.profiles where id = auth.uid();
  end if;
  v_quote := public.delivery_quote(v_city);

  select price_tier into v_tier from public.profiles where id = auth.uid();
  select wholesale_discount_pct, wholesale_min_order into v_pct, v_min from public.shop_settings where id = 1;
  v_pct := coalesce(v_pct, 0); v_min := coalesce(v_min, 0);

  -- wholesale subtotal first: below the minimum order the member pays retail prices
  if v_tier = 'wholesale' then
    for v_item in select * from jsonb_array_elements(p_items) loop
      v_qty := greatest(1, least(100000, (v_item->>'quantity')::int));
      select * into v_prod from public.products where id = (v_item->>'product_id')::uuid and is_active;
      if not found then raise exception 'product_unavailable'; end if;
      select w.price into v_price from public.product_wholesale w where w.product_id = v_prod.id;
      v_ws_total := v_ws_total + coalesce(v_price, round(v_prod.price * (1 - v_pct / 100))) * v_qty;
    end loop;
    if v_ws_total < v_min then v_tier := 'retail'; end if;
  else
    v_tier := 'retail';
  end if;

  insert into public.orders (user_id, note, payment_method, delivery, delivery_fee, delivery_zone, price_tier)
  values (auth.uid(), nullif(trim(p_note), ''), v_pay, v_delivery, (v_quote->>'fee')::numeric, v_quote->>'zone', v_tier) returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := greatest(1, least(100000, (v_item->>'quantity')::int));
    select * into v_prod from public.products where id = (v_item->>'product_id')::uuid and is_active;
    if not found then raise exception 'product_unavailable'; end if;
    v_price := v_prod.price;
    if v_tier = 'wholesale' then
      select w.price into v_price from public.product_wholesale w where w.product_id = v_prod.id;
      v_price := coalesce(v_price, round(v_prod.price * (1 - v_pct / 100)));
    end if;
    insert into public.order_items (order_id, product_id, category_id, product_name, size, unit, unit_price, quantity, line_total)
    values (v_order.id, v_prod.id, v_prod.category_id, v_prod.name, v_prod.size, v_prod.unit, v_price, v_qty, v_price * v_qty);
    v_total := v_total + v_price * v_qty;
    v_count := v_count + v_qty;
  end loop;

  update public.orders set total = v_total + v_order.delivery_fee, items_count = v_count where id = v_order.id returning * into v_order;
  return v_order;
end $$;
revoke all on function public.place_order(jsonb, text, text, uuid) from public, anon;
grant execute on function public.place_order(jsonb, text, text, uuid) to authenticated;

-- no default % off: a product without its own shop price costs shop owners the normal price
alter table public.shop_settings alter column wholesale_discount_pct set default 0;
update public.shop_settings set wholesale_discount_pct = 0 where id = 1;
