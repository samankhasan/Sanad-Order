// Sanad Order — full backup into ONE zip file (private `backups` bucket)
//
//   POST (nightly by pg_cron with header x-backup-token = Vault secret "backup_token", or by an admin with their JWT)
//     { action?: "run" }   → makes a backup now, returns { path, size, ... }
//
// The zip contains:
//   README.txt                       what is inside and how to restore it
//   manifest.json                    date, row counts per table, file counts and sizes
//   database/schema.sql              tables, constraints, indexes, enums, functions, triggers, RLS policies (public schema)
//   database/public/<table>.json     every row of every table (exact, for restoring)
//   database/public/<table>.csv      the same rows for Excel (UTF-8)
//   database/auth/users.json         sign-in accounts (incl. password hashes, so members keep their passwords)
//   database/auth/identities.json    Google sign-in links
//   files/<bucket>/<path>            every stored file: product pictures, avatars, banners, …
//
// Keeps every backup of the last 30 days plus the first backup of each month for a year.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'
import postgres from 'npm:postgres@3.4.5'
import { strToU8, zipSync, type Zippable } from 'npm:fflate@0.8.2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-backup-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const csvCell = (v: unknown) => {
  if (v == null) return ''
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v)
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
function toCsv(rows: Record<string, unknown>[]) {
  if (!rows.length) return '﻿'
  const cols = [...new Set(rows.flatMap(r => Object.keys(r)))]
  return '﻿' + [cols.join(','), ...rows.map(r => cols.map(c => csvCell(r[c])).join(','))].join('\r\n')
}

const README = (when: string, stats: string) => `SANAD ORDER — BACKUP / باکئەپ
Created: ${when} (UTC)

${stats}

ناوەڕۆک (Contents)
------------------
database/schema.sql            پێکهاتەی داتابەیس (خشتەکان، فەنکشنەکان، یاساکانی ئاسایش)
database/public/*.json         هەموو داتاکان — بۆ گەڕاندنەوە (restore)
database/public/*.csv          هەمان داتا بۆ کردنەوە لە Excel
database/auth/users.json       هەژمارەکانی چوونەژوورەوە (لەگەڵ وشەی نهێنیی شاردراوە)
files/                         هەموو وێنە و فایلەکان (وێنەی بەرهەم، پرۆفایل، ڕیکلام)

گرنگ: ئەم فایلە زانیاریی کەسیی کڕیارانی تێدایە. لە شوێنێکی پارێزراو هەڵیبگرە و بە کەسی مەدە.
IMPORTANT: this file contains customers' personal data. Keep it somewhere safe and never share it.

Restore (for a developer)
-------------------------
1. New Supabase project → run the migrations from the GitHub repo (supabase/migrations), or database/schema.sql.
2. Load auth users first (database/auth/users.json, identities.json) into auth.users / auth.identities,
   then every database/public/<table>.json with  insert into public.<table> select * from json_populate_recordset(null::public.<table>, '<json>')
   (parents first: categories, subcategories, profiles, products, orders, order_items, …).
3. Upload files/<bucket>/… to the storage buckets with the same names and paths.
`

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const url = Deno.env.get('SUPABASE_URL')!
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
  const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 1, idle_timeout: 5 })
  let source = 'manual'
  try {
    // --- who may run it: the nightly job (Vault token) or a signed-in admin
    const token = req.headers.get('x-backup-token')
    if (token) {
      const [row] = await sql`select decrypted_secret as s from vault.decrypted_secrets where name = 'backup_token'`
      if (!row?.s || row.s !== token) return json({ error: 'forbidden' }, 403)
      source = 'schedule'
    } else {
      const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
      const { data: u } = await admin.auth.getUser(jwt)
      if (!u.user) return json({ error: 'unauthorized' }, 401)
      const { data: me } = await admin.from('profiles').select('role, blocked_at').eq('id', u.user.id).single()
      if (me?.role !== 'admin' || me?.blocked_at) return json({ error: 'forbidden' }, 403)
    }

    const started = new Date()
    const zip: Zippable = {}
    const counts: Record<string, number> = {}

    // --- every table of the public schema: JSON (exact) + CSV (Excel)
    const tables = await sql`select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`
    for (const { table_name: t } of tables) {
      const [{ rows }] = await sql`select coalesce(json_agg(x), '[]'::json) as rows from ${sql('public')}.${sql(t)} x`
      counts[t] = rows.length
      zip[`database/public/${t}.json`] = [strToU8(JSON.stringify(rows, null, 1)), { level: 6 }]
      zip[`database/public/${t}.csv`] = [strToU8(toCsv(rows)), { level: 6 }]
    }

    // --- sign-in accounts (password hashes stay hashed; needed so members keep their passwords after a restore)
    const [{ users }] = await sql`select coalesce(json_agg(x), '[]'::json) as users from auth.users x`
    const [{ ids }] = await sql`select coalesce(json_agg(x), '[]'::json) as ids from auth.identities x`
    zip['database/auth/users.json'] = [strToU8(JSON.stringify(users, null, 1)), { level: 6 }]
    zip['database/auth/identities.json'] = [strToU8(JSON.stringify(ids, null, 1)), { level: 6 }]
    counts['auth.users'] = users.length

    // --- schema: enums, tables (columns + defaults), constraints, indexes, functions, triggers, policies
    const parts: string[] = [`-- Sanad Order schema snapshot ${started.toISOString()} (public schema)\n-- The authoritative history is supabase/migrations in the GitHub repo.\n`]
    for (const e of await sql`select t.typname, string_agg(quote_literal(e.enumlabel), ', ' order by e.enumsortorder) as labels
                               from pg_type t join pg_enum e on e.enumtypid = t.oid join pg_namespace n on n.oid = t.typnamespace
                               where n.nspname = 'public' group by t.typname`) {
      parts.push(`create type public.${e.typname} as enum (${e.labels});`)
    }
    for (const tb of await sql`select c.oid, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by c.relname`) {
      const cols = await sql`select a.attname, format_type(a.atttypid, a.atttypmod) as type, a.attnotnull, pg_get_expr(d.adbin, d.adrelid) as def, a.attidentity
                             from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                             where a.attrelid = ${tb.oid} and a.attnum > 0 and not a.attisdropped order by a.attnum`
      const lines = cols.map(c => `  ${c.attname} ${c.type}${c.attidentity === 'a' ? ' generated always as identity' : c.attidentity === 'd' ? ' generated by default as identity' : ''}${c.def && !c.attidentity ? ` default ${c.def}` : ''}${c.attnotnull ? ' not null' : ''}`)
      const cons = await sql`select conname, pg_get_constraintdef(oid) as def from pg_constraint where conrelid = ${tb.oid} and contype in ('p','u','c') order by contype desc`
      cons.forEach(c => lines.push(`  constraint ${c.conname} ${c.def}`))
      parts.push(`\ncreate table public.${tb.relname} (\n${lines.join(',\n')}\n);`)
    }
    for (const f of await sql`select c.relname, k.conname, pg_get_constraintdef(k.oid) as def from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and k.contype = 'f'`) {
      parts.push(`alter table public.${f.relname} add constraint ${f.conname} ${f.def};`)
    }
    for (const i of await sql`select indexdef from pg_indexes i where schemaname = 'public' and not exists (select 1 from pg_constraint k where k.conname = i.indexname)`) parts.push(`${i.indexdef};`)
    for (const r of await sql`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity`) parts.push(`alter table public.${r.relname} enable row level security;`)
    for (const fn of await sql`select pg_get_functiondef(p.oid) as def from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prokind = 'f' order by p.proname`) parts.push(`\n${fn.def};`)
    for (const tr of await sql`select pg_get_triggerdef(t.oid) as def from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal`) parts.push(`${tr.def};`)
    for (const p of await sql`select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check from pg_policies where schemaname in ('public','storage')`) {
      parts.push(`create policy "${p.policyname}" on ${p.schemaname}.${p.tablename} as ${p.permissive} for ${p.cmd} to ${(p.roles as string[]).join(', ')}${p.qual ? ` using (${p.qual})` : ''}${p.with_check ? ` with check (${p.with_check})` : ''};`)
    }
    zip['database/schema.sql'] = [strToU8(parts.join('\n')), { level: 6 }]

    // --- every stored file (except older backups)
    const objects = await sql`select bucket_id, name, (metadata->>'size')::bigint as size from storage.objects where bucket_id <> 'backups' order by bucket_id, name`
    let fileBytes = 0, fileCount = 0, missing = 0
    for (let i = 0; i < objects.length; i += 8) {
      await Promise.all(objects.slice(i, i + 8).map(async o => {
        const { data, error } = await admin.storage.from(o.bucket_id).download(o.name)
        if (error || !data) { missing++; return }
        const buf = new Uint8Array(await data.arrayBuffer())
        // pictures are already compressed → store them as they are (fast, no CPU)
        zip[`files/${o.bucket_id}/${o.name}`] = [buf, { level: /\.(webp|jpe?g|png|gif|avif|mp4|zip|pdf)$/i.test(o.name) ? 0 : 6 }]
        fileBytes += buf.length; fileCount++
      }))
    }

    const stamp = started.toISOString().replace(/[:T]/g, '-').slice(0, 16)
    const manifest = { app: 'Sanad Order', created_at: started.toISOString(), source, tables: counts, files: fileCount, files_missing: missing, files_bytes: fileBytes }
    const stats = `Tables: ${Object.keys(counts).length} · Rows: ${Object.values(counts).reduce((a, b) => a + b, 0)} · Files: ${fileCount} (${(fileBytes / 1048576).toFixed(1)} MB)`
    zip['manifest.json'] = [strToU8(JSON.stringify(manifest, null, 2)), { level: 6 }]
    zip['README.txt'] = [strToU8(README(started.toISOString().slice(0, 16).replace('T', ' '), stats)), { level: 6 }]

    const bytes = zipSync(zip)
    const path = `${stamp.slice(0, 7)}/sanad-backup-${stamp}.zip`
    const { error: upErr } = await admin.storage.from('backups').upload(path, bytes, { contentType: 'application/zip', upsert: true })
    if (upErr) throw upErr

    // --- retention: everything from the last 30 days + the first backup of each month for 12 months
    const all = await sql`select name, created_at from storage.objects where bucket_id = 'backups' order by created_at`
    const firstOfMonth = new Set<string>()
    const seen = new Set<string>()
    all.forEach(o => { const m = String(o.name).slice(0, 7); if (!seen.has(m)) { seen.add(m); firstOfMonth.add(o.name) } })
    const now = Date.now()
    const drop = all.filter(o => {
      const age = now - new Date(o.created_at).getTime()
      return age > 30 * 864e5 && (!firstOfMonth.has(o.name) || age > 366 * 864e5)
    }).map(o => o.name as string)
    if (drop.length) await admin.storage.from('backups').remove(drop)

    return json({ ok: true, path, size: bytes.length, ...manifest, removed_old: drop.length })
  } catch (e) {
    const message = `Backup failed: ${(e as Error).message ?? e}`.slice(0, 500)
    // shows up in Admin → Errors
    await sql`select public.log_client_error(${message}, ${String((e as Error).stack ?? '').slice(0, 2000)}, 'backup', 'server', 'server', ${source}, 'server-backup')`.catch(() => {})
    return json({ error: message }, 500)
  } finally {
    await sql.end({ timeout: 2 }).catch(() => {})
  }
})
