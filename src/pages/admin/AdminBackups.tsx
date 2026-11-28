import { useCallback, useEffect, useState } from 'react'
import { Archive, CalendarClock, CloudDownload, Code2, DatabaseBackup, HardDriveDownload, Images, Info, ShieldCheck, Trash2, Users } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { cn } from '../../lib/format'
import { ErrorBox, Skeleton, Spinner } from '../../components/ui'

interface BackupFile { path: string; name: string; size: number; created_at: string }

const mb = (b: number) => b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`

/** Admin → Backups: a full backup (database + accounts + all pictures) is made every night as one zip;
 *  admins can make one now and download any of them to their computer. */
export default function AdminBackups() {
  const { t, lang } = usePrefs()
  const toast = useToast()
  const [list, setList] = useState<BackupFile[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    // backups live in folders per month: YYYY-MM/sanad-backup-….zip
    const { data: months, error } = await supabase.storage.from('backups').list('', { limit: 100, sortBy: { column: 'name', order: 'desc' } })
    if (error) { setError(error.message); return }
    const files: BackupFile[] = []
    for (const m of (months ?? []).filter(x => !x.id)) {
      const { data } = await supabase.storage.from('backups').list(m.name, { limit: 100, sortBy: { column: 'name', order: 'desc' } })
      ;(data ?? []).filter(f => f.name.endsWith('.zip')).forEach(f => files.push({
        path: `${m.name}/${f.name}`, name: f.name, size: Number((f.metadata as { size?: number } | null)?.size ?? 0), created_at: f.created_at ?? ''
      }))
    }
    files.sort((a, b) => b.created_at.localeCompare(a.created_at))
    setList(files)
  }, [])
  useEffect(() => { load() }, [load])

  async function backupNow() {
    setBusy('now')
    const { data, error } = await supabase.functions.invoke('backup', { body: { action: 'run' } })
    setBusy(null)
    if (error || data?.error) { toast(data?.error || error?.message || 'Backup failed', 'error'); return }
    toast(t('bkDone'))
    load()
  }
  async function download(f: BackupFile) {
    setBusy(f.path)
    const { data, error } = await supabase.storage.from('backups').createSignedUrl(f.path, 120, { download: f.name })
    setBusy(null)
    if (error || !data) { toast(error?.message ?? 'Error', 'error'); return }
    const a = document.createElement('a')
    a.href = data.signedUrl; a.download = f.name; a.rel = 'noopener'
    document.body.appendChild(a); a.click(); a.remove()
  }
  async function remove(f: BackupFile) {
    if (!confirm(t('bkDeleteConfirm'))) return
    setBusy(f.path)
    const { error } = await supabase.storage.from('backups').remove([f.path])
    setBusy(null)
    if (error) toast(error.message, 'error'); else load()
  }

  const fmt = (iso: string) => new Date(iso).toLocaleString(lang === 'en' ? 'en-GB' : 'ar-IQ', { dateStyle: 'full', timeStyle: 'short', numberingSystem: 'latn' } as Intl.DateTimeFormatOptions)
  const latest = list?.[0]
  const fresh = latest && Date.now() - new Date(latest.created_at).getTime() < 36 * 3600e3

  return (
    <div className="space-y-4 pb-8">
      {/* status */}
      <section className={cn('rounded-3xl p-5', fresh ? 'bg-emerald-50 text-emerald-950 dark:bg-emerald-500/10 dark:text-emerald-100' : 'bg-amber-50 text-amber-950 dark:bg-amber-500/10 dark:text-amber-100')}>
        <div className="flex items-start gap-3">
          <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl text-white', fresh ? 'bg-emerald-500' : 'bg-amber-500')}>{fresh ? <ShieldCheck className="size-6" /> : <DatabaseBackup className="size-6" />}</span>
          <div className="min-w-0 flex-1">
            <p className="font-extrabold">{fresh ? t('bkProtected') : t('bkNoRecent')}</p>
            <p className="mt-0.5 text-xs leading-5 opacity-80">{latest ? `${t('bkLast')}: ${fmt(latest.created_at)}` : t('bkNone')}</p>
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          {latest && (
            <button onClick={() => download(latest)} disabled={!!busy} className="btn min-h-13 w-full bg-emerald-600 text-[15px] text-white">
              {busy === latest.path ? <Spinner className="size-4" /> : <HardDriveDownload className="size-5" />}{t('bkDownloadLatest')}
            </button>
          )}
          <button onClick={backupNow} disabled={!!busy} className="btn btn-ghost min-h-12 w-full bg-white/70 text-sm dark:bg-white/5">
            {busy === 'now' ? <Spinner className="size-4" /> : <Archive className="size-5" />}{busy === 'now' ? t('bkWorking') : t('bkNow')}
          </button>
        </div>
      </section>

      {/* what is inside */}
      <section className="card grid gap-4 p-4 sm:grid-cols-2">
        {[
          [<CalendarClock key="a" className="size-5" />, t('bkAuto'), t('bkAutoHint')],
          [<Users key="b" className="size-5" />, t('bkWhatData'), t('bkWhatDataHint')],
          [<Images key="c" className="size-5" />, t('bkWhatFiles'), t('bkWhatFilesHint')],
          [<Code2 key="d" className="size-5" />, t('bkWhatCode'), t('bkWhatCodeHint')]
        ].map(([icon, title, hint], i) => (
          <div key={i} className="flex gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl surface-2">{icon}</span>
            <div className="min-w-0"><p className="text-sm font-extrabold">{title}</p><p className="text-xs leading-5 text-2">{hint}</p></div>
          </div>
        ))}
      </section>
      <p className="flex items-start gap-2 rounded-2xl surface-2 p-3 text-xs font-semibold leading-5 text-2"><Info className="mt-0.5 size-4 shrink-0" />{t('bkTip')}</p>

      {/* list */}
      <div>
        <h2 className="mb-2 px-1 text-xs font-extrabold uppercase tracking-wide text-2">{t('bkAll')} {list && <bdi dir="ltr">({list.length})</bdi>}</h2>
        {error && <ErrorBox message={error} onRetry={load} />}
        {!list && !error && <Skeleton className="h-40 rounded-3xl" />}
        {list?.length === 0 && <p className="card p-6 text-center text-sm text-2">{t('bkNone')}</p>}
        {!!list?.length && (
          <ul className="card divide-y divide-[var(--border)] overflow-hidden">
            {list.map((f, i) => (
              <li key={f.path} className="flex items-center gap-3 p-3">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl surface-2"><Archive className="size-5 text-2" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">{fmt(f.created_at)}{i === 0 && <span className="chip ms-2 bg-emerald-100 text-[10px] text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300">{t('bkNewest')}</span>}</p>
                  <p className="text-[11px] text-2" dir="ltr">{f.name} · {mb(f.size)}</p>
                </div>
                <button onClick={() => download(f)} disabled={!!busy} aria-label={t('bkDownload')} className="grid size-11 place-items-center rounded-xl bg-[var(--primary)] text-[var(--on-primary)]">
                  {busy === f.path ? <Spinner className="size-4" /> : <CloudDownload className="size-5" />}
                </button>
                <button onClick={() => remove(f)} disabled={!!busy} aria-label={t('delete')} className="grid size-11 place-items-center rounded-xl text-rose-600 active:bg-[var(--surface-2)]"><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
