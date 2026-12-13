-- 1) Ask an expert: a member's message can carry a photo and the product it is about
alter table public.support_messages add column if not exists image_url text;
alter table public.support_messages add column if not exists product_id uuid references public.products(id) on delete set null;
create index if not exists support_messages_product_idx on public.support_messages(product_id);

-- 2) How to use: per-product usage guide (ku / ar / en), coats, drying time, coverage and a video link
alter table public.products add column if not exists usage text;
alter table public.products add column if not exists usage_ar text;
alter table public.products add column if not exists usage_en text;
alter table public.products add column if not exists coats smallint check (coats is null or coats between 1 and 10);
alter table public.products add column if not exists dry_hours numeric(5,1) check (dry_hours is null or dry_hours between 0 and 999);
alter table public.products add column if not exists coverage text check (coverage is null or length(coverage) <= 40);
alter table public.products add column if not exists video_url text check (video_url is null or video_url ~* '^https://');

-- 3) Cart reminder: the app keeps a copy of the member's cart on the server; a job reminds them once,
--    24 h after the last change, if they have not ordered since.
create table if not exists public.cart_snapshots (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  items jsonb not null default '[]',
  items_count int not null default 0 check (items_count >= 0),
  updated_at timestamptz not null default now(),
  reminded_at timestamptz
);
alter table public.cart_snapshots enable row level security;
create policy "cart: own" on public.cart_snapshots for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update, delete on public.cart_snapshots to authenticated;
grant all on public.cart_snapshots to service_role;

-- an order empties the snapshot
create or replace function public.clear_cart_snapshot() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.cart_snapshots where user_id = new.user_id;
  return new;
end $$;
revoke all on function public.clear_cart_snapshot() from public, anon, authenticated;
drop trigger if exists orders_clear_cart_snapshot on public.orders;
create trigger orders_clear_cart_snapshot after insert on public.orders
  for each row execute function public.clear_cart_snapshot();

-- members due a reminder (called by the send-push function with the service role)
create or replace function public.cart_reminders_due()
returns table (user_id uuid, lang text, items_count int, first_product text, image_url text)
language sql stable security definer set search_path = public as $$
  select c.user_id, coalesce(p.lang, 'ku'), c.items_count,
         (select pr.name from public.products pr where pr.id = (c.items->0->>'product_id')::uuid),
         (select pr.image_url from public.products pr where pr.id = (c.items->0->>'product_id')::uuid)
  from public.cart_snapshots c
  join public.profiles p on p.id = c.user_id
  where c.items_count > 0
    and c.updated_at < now() - interval '24 hours'
    and c.updated_at > now() - interval '7 days'
    and (c.reminded_at is null or c.reminded_at < c.updated_at)
    and p.blocked_at is null and p.role = 'customer'
    and not exists (select 1 from public.orders o where o.user_id = c.user_id and o.created_at > c.updated_at)
  limit 500
$$;
revoke all on function public.cart_reminders_due() from public, anon, authenticated;
grant execute on function public.cart_reminders_due() to service_role;

-- token the hourly job sends to the function (kept in the Vault, never in code)
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'cron_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cron_token', 'Sanad Order: scheduled jobs → edge functions');
  end if;
end $$;
create or replace function public.cron_token_ok(p_token text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(p_token, '') <> '' and p_token = (select decrypted_secret from vault.decrypted_secrets where name = 'cron_token')
$$;
revoke all on function public.cron_token_ok(text) from public, anon, authenticated;
grant execute on function public.cron_token_ok(text) to service_role;

select cron.unschedule(jobid) from cron.job where jobname = 'sanad-cart-reminders';
select cron.schedule('sanad-cart-reminders', '17 * * * *', $job$
  select net.http_post(
    url := 'https://sqyldiaacqcaozowrwgn.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-cron-token', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_token')),
    body := '{"action":"cart_reminders"}'::jsonb,
    timeout_milliseconds := 60000)
$job$);
