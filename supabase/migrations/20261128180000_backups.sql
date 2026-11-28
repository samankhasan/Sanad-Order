-- Automatic backups: every night the `backup` edge function zips the whole database (all tables, sign-in accounts,
-- schema) and every stored file (product pictures, avatars, banners) into one file in the private `backups` bucket.
-- Admins download them from Admin → Backups.

-- private bucket, admins can list / download / delete; only the edge function (service role) writes
insert into storage.buckets (id, name, public) values ('backups', 'backups', false)
on conflict (id) do update set public = false;

drop policy if exists "backups: admin read" on storage.objects;
create policy "backups: admin read" on storage.objects for select to authenticated
  using (bucket_id = 'backups' and public.is_admin());
drop policy if exists "backups: admin delete" on storage.objects;
create policy "backups: admin delete" on storage.objects for delete to authenticated
  using (bucket_id = 'backups' and public.is_admin());

-- a random token (kept in the Vault, never in code) lets the nightly job call the function
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'backup_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'backup_token', 'Sanad Order: nightly backup trigger');
  end if;
end $$;

-- nightly at 00:30 UTC (03:30 in Iraq)
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'sanad-daily-backup';
select cron.schedule('sanad-daily-backup', '30 0 * * *', $job$
  select net.http_post(
    url := 'https://sqyldiaacqcaozowrwgn.supabase.co/functions/v1/backup',
    headers := jsonb_build_object('Content-Type', 'application/json',
                                  'x-backup-token', (select decrypted_secret from vault.decrypted_secrets where name = 'backup_token')),
    body := '{"source":"schedule"}'::jsonb,
    timeout_milliseconds := 150000)
$job$);
