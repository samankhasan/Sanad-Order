-- Review photos: up to 3 pictures per review, each one the reviewer uploaded to their own folder in the avatars bucket.

create or replace function public.review_photos_ok(p_photos text[], p_user uuid)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(array_length(p_photos, 1), 0) <= 3
    and not exists (
      select 1 from unnest(coalesce(p_photos, '{}')) u
      where u not like 'https://sqyldiaacqcaozowrwgn.supabase.co/storage/v1/object/public/avatars/' || p_user::text || '/%'
         or length(u) > 300
    )
$$;

alter table public.product_reviews add column if not exists photos text[] not null default '{}';
alter table public.product_reviews drop constraint if exists product_reviews_photos_ok;
alter table public.product_reviews add constraint product_reviews_photos_ok check (public.review_photos_ok(photos, user_id));

drop function if exists public.product_reviews_list(uuid, int);
create function public.product_reviews_list(p_product uuid, p_limit int default 20)
returns table (id uuid, rating smallint, comment text, created_at timestamptz, reviewer text, avatar_url text, verified boolean, mine boolean, photos text[])
language sql stable security definer set search_path = public as $$
  select r.id, r.rating, r.comment, r.updated_at,
    split_part(coalesce(nullif(trim(p.full_name), ''), '—'), ' ', 1), p.avatar_url,
    exists (select 1 from public.orders o join public.order_items i on i.order_id = o.id
            where o.user_id = r.user_id and o.status = 'delivered' and i.product_id = r.product_id),
    r.user_id = (select auth.uid()),
    r.photos
  from public.product_reviews r join public.profiles p on p.id = r.user_id
  where r.product_id = p_product
  order by (cardinality(r.photos) > 0) desc, (r.comment is not null) desc, r.updated_at desc
  limit least(greatest(p_limit, 1), 50)
$$;
grant execute on function public.product_reviews_list(uuid, int) to anon, authenticated;
