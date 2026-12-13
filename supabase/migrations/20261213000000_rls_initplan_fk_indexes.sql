-- Performance: evaluate auth.uid() once per query in RLS policies (not once per row),
-- and index the foreign keys the linter flagged.
do $$
declare r record; q text; c text; sql text;
begin
  for r in select schemaname, tablename, policyname, qual, with_check from pg_policies
           where schemaname = 'public' and (qual ~ 'auth\.uid\(\)' or with_check ~ 'auth\.uid\(\)') loop
    -- protect the already-wrapped form, wrap the bare calls, then restore
    q := replace(replace(replace(r.qual, '( SELECT auth.uid() AS uid)', '§W§'), 'auth.uid()', '( SELECT auth.uid() AS uid)'), '§W§', '( SELECT auth.uid() AS uid)');
    c := replace(replace(replace(r.with_check, '( SELECT auth.uid() AS uid)', '§W§'), 'auth.uid()', '( SELECT auth.uid() AS uid)'), '§W§', '( SELECT auth.uid() AS uid)');
    if q is not distinct from r.qual and c is not distinct from r.with_check then continue; end if;
    sql := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if q is not null then sql := sql || ' using (' || q || ')'; end if;
    if c is not null then sql := sql || ' with check (' || c || ')'; end if;
    execute sql;
  end loop;
end $$;

create index if not exists challenges_created_by_idx on public.challenges(created_by);
create index if not exists delivery_places_zone_idx on public.delivery_places(zone);
create index if not exists orders_payment_method_idx on public.orders(payment_method);
create index if not exists product_reviews_order_idx on public.product_reviews(order_id);
create index if not exists product_reviews_user_idx on public.product_reviews(user_id);
create index if not exists rewards_created_by_idx on public.rewards(created_by);
create index if not exists support_messages_replied_by_idx on public.support_messages(replied_by);
create index if not exists wholesale_requests_decided_by_idx on public.wholesale_requests(decided_by);
