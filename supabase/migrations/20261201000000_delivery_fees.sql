-- Delivery fees by zone: Erbil city 3,000 · the rest of the Kurdistan Region 5,000 · the rest of Iraq 8,000 IQD.
-- Admins change the fees and move any city to another zone (Admin → Delivery fees). The fee is worked out
-- on the server when the order is placed (from the delivery address's city) and added to the order total.

create table if not exists public.delivery_zones (
  code text primary key,
  name_ku text not null, name_ar text not null, name_en text not null,
  fee numeric(14,2) not null default 0 check (fee >= 0 and fee <= 10000000),
  sort_order int not null default 0
);
insert into public.delivery_zones (code, name_ku, name_ar, name_en, fee, sort_order) values
  ('erbil', 'ناو شاری هەولێر', 'داخل مدينة أربيل', 'Erbil city', 3000, 1),
  ('kurdistan', 'دەوروبەری هەولێر و شارەکانی کوردستان', 'ضواحي أربيل ومدن إقليم كردستان', 'Around Erbil & Kurdistan Region', 5000, 2),
  ('iraq', 'شارەکانی تری عێراق', 'باقي مدن العراق', 'Rest of Iraq', 8000, 3)
on conflict (code) do nothing;

create table if not exists public.delivery_places (
  city text primary key,
  governorate text not null,
  zone text not null references public.delivery_zones(code) on update cascade
);
insert into public.delivery_places (city, governorate, zone) values
  ('Erbil', 'Erbil', 'erbil'),
  ('Ankawa', 'Erbil', 'erbil'),
  ('Soran', 'Erbil', 'kurdistan'),
  ('Shaqlawa', 'Erbil', 'kurdistan'),
  ('Koya', 'Erbil', 'kurdistan'),
  ('Rawanduz', 'Erbil', 'kurdistan'),
  ('Choman', 'Erbil', 'kurdistan'),
  ('Mergasor', 'Erbil', 'kurdistan'),
  ('Khabat', 'Erbil', 'kurdistan'),
  ('Makhmour', 'Erbil', 'kurdistan'),
  ('Bnaslawa', 'Erbil', 'kurdistan'),
  ('Daratu', 'Erbil', 'kurdistan'),
  ('Harir', 'Erbil', 'kurdistan'),
  ('Qushtapa', 'Erbil', 'kurdistan'),
  ('Sidakan', 'Erbil', 'kurdistan'),
  ('Diana', 'Erbil', 'kurdistan'),
  ('Sulaymaniyah', 'Sulaymaniyah', 'kurdistan'),
  ('Ranya', 'Sulaymaniyah', 'kurdistan'),
  ('Qaladze', 'Sulaymaniyah', 'kurdistan'),
  ('Chamchamal', 'Sulaymaniyah', 'kurdistan'),
  ('Kalar', 'Sulaymaniyah', 'kurdistan'),
  ('Darbandikhan', 'Sulaymaniyah', 'kurdistan'),
  ('Penjwen', 'Sulaymaniyah', 'kurdistan'),
  ('Said Sadiq', 'Sulaymaniyah', 'kurdistan'),
  ('Dukan', 'Sulaymaniyah', 'kurdistan'),
  ('Mawat', 'Sulaymaniyah', 'kurdistan'),
  ('Sharbazher', 'Sulaymaniyah', 'kurdistan'),
  ('Kifri', 'Sulaymaniyah', 'kurdistan'),
  ('Bazian', 'Sulaymaniyah', 'kurdistan'),
  ('Arbat', 'Sulaymaniyah', 'kurdistan'),
  ('Tanjaro', 'Sulaymaniyah', 'kurdistan'),
  ('Duhok', 'Duhok', 'kurdistan'),
  ('Zakho', 'Duhok', 'kurdistan'),
  ('Akre', 'Duhok', 'kurdistan'),
  ('Amedi', 'Duhok', 'kurdistan'),
  ('Semel', 'Duhok', 'kurdistan'),
  ('Bardarash', 'Duhok', 'kurdistan'),
  ('Shekhan', 'Duhok', 'kurdistan'),
  ('Sarsing', 'Duhok', 'kurdistan'),
  ('Batifa', 'Duhok', 'kurdistan'),
  ('Faida', 'Duhok', 'kurdistan'),
  ('Halabja', 'Halabja', 'kurdistan'),
  ('Khurmal', 'Halabja', 'kurdistan'),
  ('Sirwan', 'Halabja', 'kurdistan'),
  ('Biara', 'Halabja', 'kurdistan'),
  ('Kirkuk', 'Kirkuk', 'iraq'),
  ('Dibis', 'Kirkuk', 'iraq'),
  ('Hawija', 'Kirkuk', 'iraq'),
  ('Daquq', 'Kirkuk', 'iraq'),
  ('Altun Kupri', 'Kirkuk', 'iraq'),
  ('Mosul', 'Nineveh', 'iraq'),
  ('Sinjar', 'Nineveh', 'iraq'),
  ('Tal Afar', 'Nineveh', 'iraq'),
  ('Bashiqa', 'Nineveh', 'iraq'),
  ('Hamdaniya', 'Nineveh', 'iraq'),
  ('Baghdad', 'Baghdad', 'iraq'),
  ('Abu Ghraib', 'Baghdad', 'iraq'),
  ('Mahmudiyah', 'Baghdad', 'iraq'),
  ('Basra', 'Basra', 'iraq'),
  ('Zubair', 'Basra', 'iraq'),
  ('Umm Qasr', 'Basra', 'iraq'),
  ('Abu Al-Khasib', 'Basra', 'iraq'),
  ('Tikrit', 'Salahaddin', 'iraq'),
  ('Samarra', 'Salahaddin', 'iraq'),
  ('Tuz Khurmatu', 'Salahaddin', 'iraq'),
  ('Baiji', 'Salahaddin', 'iraq'),
  ('Balad', 'Salahaddin', 'iraq'),
  ('Baqubah', 'Diyala', 'iraq'),
  ('Khanaqin', 'Diyala', 'iraq'),
  ('Jalawla', 'Diyala', 'iraq'),
  ('Muqdadiyah', 'Diyala', 'iraq'),
  ('Ramadi', 'Anbar', 'iraq'),
  ('Fallujah', 'Anbar', 'iraq'),
  ('Haditha', 'Anbar', 'iraq'),
  ('Hit', 'Anbar', 'iraq'),
  ('Hilla', 'Babil', 'iraq'),
  ('Musayyib', 'Babil', 'iraq'),
  ('Iskandariya', 'Babil', 'iraq'),
  ('Karbala', 'Karbala', 'iraq'),
  ('Ain al-Tamr', 'Karbala', 'iraq'),
  ('Najaf', 'Najaf', 'iraq'),
  ('Kufa', 'Najaf', 'iraq'),
  ('Kut', 'Wasit', 'iraq'),
  ('Suwaira', 'Wasit', 'iraq'),
  ('Numaniyah', 'Wasit', 'iraq'),
  ('Diwaniyah', 'Qadisiyah', 'iraq'),
  ('Afak', 'Qadisiyah', 'iraq'),
  ('Amarah', 'Maysan', 'iraq'),
  ('Majar al-Kabir', 'Maysan', 'iraq'),
  ('Nasiriyah', 'Dhi Qar', 'iraq'),
  ('Shatrah', 'Dhi Qar', 'iraq'),
  ('Suq al-Shuyukh', 'Dhi Qar', 'iraq'),
  ('Samawah', 'Muthanna', 'iraq'),
  ('Rumaitha', 'Muthanna', 'iraq')
on conflict (city) do nothing;

alter table public.delivery_zones enable row level security;
alter table public.delivery_places enable row level security;
drop policy if exists "delivery_zones: read" on public.delivery_zones;
create policy "delivery_zones: read" on public.delivery_zones for select to anon, authenticated using (true);
drop policy if exists "delivery_zones: admin" on public.delivery_zones;
create policy "delivery_zones: admin" on public.delivery_zones for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "delivery_places: read" on public.delivery_places;
create policy "delivery_places: read" on public.delivery_places for select to anon, authenticated using (true);
drop policy if exists "delivery_places: admin" on public.delivery_places;
create policy "delivery_places: admin" on public.delivery_places for update to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.delivery_zones, public.delivery_places to anon, authenticated;
grant update (fee) on public.delivery_zones to authenticated;
grant update (zone) on public.delivery_places to authenticated;
grant all on public.delivery_zones, public.delivery_places to service_role;

-- the zone and fee for a city (unknown or empty city → the "rest of Iraq" zone)
create or replace function public.delivery_quote(p_city text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('zone', z.code, 'fee', z.fee)
  from public.delivery_zones z
  where z.code = coalesce((select zone from public.delivery_places where lower(city) = lower(trim(p_city))), 'iraq')
$$;
grant execute on function public.delivery_quote(text) to anon, authenticated;

alter table public.orders add column if not exists delivery_fee numeric(14,2) not null default 0,
  add column if not exists delivery_zone text;

-- place_order: same as before + delivery fee from the address city (or the member's city), added to the total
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

  insert into public.orders (user_id, note, payment_method, delivery, delivery_fee, delivery_zone)
  values (auth.uid(), nullif(trim(p_note), ''), v_pay, v_delivery, (v_quote->>'fee')::numeric, v_quote->>'zone') returning * into v_order;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := greatest(1, least(100000, (v_item->>'quantity')::int));
    select * into v_prod from public.products where id = (v_item->>'product_id')::uuid and is_active;
    if not found then raise exception 'product_unavailable'; end if;
    insert into public.order_items (order_id, product_id, category_id, product_name, size, unit, unit_price, quantity, line_total)
    values (v_order.id, v_prod.id, v_prod.category_id, v_prod.name, v_prod.size, v_prod.unit, v_prod.price, v_qty, v_prod.price * v_qty);
    v_total := v_total + v_prod.price * v_qty;
    v_count := v_count + v_qty;
  end loop;

  update public.orders set total = v_total + v_order.delivery_fee, items_count = v_count where id = v_order.id returning * into v_order;
  return v_order;
end $$;
revoke all on function public.place_order(jsonb, text, text, uuid) from public, anon;
grant execute on function public.place_order(jsonb, text, text, uuid) to authenticated;
