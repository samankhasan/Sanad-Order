-- Split the 'admin write' FOR ALL policies into insert/update/delete so reads check one policy,
-- and evaluate the role helpers once per query ((select fn())) instead of once per row.
drop policy if exists "categories: admin write" on public.categories;
create policy "categories: admin insert" on public.categories for insert to authenticated with check ((select public.is_admin()));
create policy "categories: admin update" on public.categories for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "categories: admin delete" on public.categories for delete to authenticated using ((select public.is_admin()));
drop policy if exists "products: admin write" on public.products;
create policy "products: admin insert" on public.products for insert to authenticated with check ((select public.is_admin()));
create policy "products: admin update" on public.products for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "products: admin delete" on public.products for delete to authenticated using ((select public.is_admin()));
drop policy if exists "subcategories: admin write" on public.subcategories;
create policy "subcategories: admin insert" on public.subcategories for insert to authenticated with check ((select public.is_admin()));
create policy "subcategories: admin update" on public.subcategories for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "subcategories: admin delete" on public.subcategories for delete to authenticated using ((select public.is_admin()));
drop policy if exists "challenges: admin write" on public.challenges;
create policy "challenges: admin insert" on public.challenges for insert to authenticated with check ((select public.is_admin()));
create policy "challenges: admin update" on public.challenges for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "challenges: admin delete" on public.challenges for delete to authenticated using ((select public.is_admin()));
drop policy if exists "wholesale prices: admin write" on public.product_wholesale;
create policy "wholesale prices: admin insert" on public.product_wholesale for insert to authenticated with check ((select public.is_admin()));
create policy "wholesale prices: admin update" on public.product_wholesale for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "wholesale prices: admin delete" on public.product_wholesale for delete to authenticated using ((select public.is_admin()));
alter policy "categories: public read" on public.categories using (is_active or (select public.is_admin()));
alter policy "subcategories: public read" on public.subcategories using (is_active or (select public.is_admin()));
alter policy "products: public read" on public.products using (is_active or (select public.is_staff()));
alter policy "challenges: members read published" on public.challenges using (is_active or (select public.is_admin()));
alter policy "wholesale prices: staff or wholesale read" on public.product_wholesale using ((select public.is_staff()) or (select public.is_wholesale()));
alter policy "products: operator insert" on public.products with check ((select public.is_staff()));
