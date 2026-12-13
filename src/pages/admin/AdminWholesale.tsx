import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Clock, Phone, Save, Store, X } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { dateTime, money } from '../../lib/format'
import { ErrorBox, Skeleton, Spinner } from '../../components/ui'

interface Req { id: string; user_id: string; shop_name: string; city: string | null; note: string | null; status: string; created_at: string
  profiles: { full_name: string | null; phone: string | null } | null }

/** Admin → Shop owners: wholesale settings (minimum order) and the "I'm a shop owner" requests. */
export default function AdminWholesale() {
  const { t, lang } = usePrefs()
  const toast = useToast()
  const [s, setS] = useState<{ pct: string; min: string } | null>(null)
  const [reqs, setReqs] = useState<Req[] | null>(null)
  const [shops, setShops] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    setError(null)
    const [a, b, c] = await Promise.all([
      supabase.from('shop_settings').select('wholesale_discount_pct, wholesale_min_order').eq('id', 1).single(),
      supabase.from('wholesale_requests').select('id, user_id, shop_name, city, note, status, created_at, profiles!wholesale_requests_user_id_fkey(full_name, phone)').eq('status', 'pending').order('created_at'),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('price_tier', 'wholesale')
    ])
    if (a.error || b.error) { setError((a.error || b.error)!.message); return }
    setS({ pct: String(Number(a.data.wholesale_discount_pct)), min: String(Number(a.data.wholesale_min_order)) })
    setReqs(b.data as unknown as Req[])
    setShops(c.count ?? 0)
  }, [])
  useEffect(() => { load() }, [load])

  async function saveSettings() {
    if (!s) return
    const min = Math.max(0, Number(s.min) || 0)
    setBusy('settings')
    const { error } = await supabase.from('shop_settings').update({ wholesale_min_order: min, updated_at: new Date().toISOString() }).eq('id', 1)
    setBusy(null)
    if (error) toast(error.message, 'error'); else { toast(t('saved')); setS({ ...s, min: String(min) }) }
  }

  async function decide(r: Req, approve: boolean) {
    if (!confirm(`${r.shop_name}\n${approve ? t('wsApprove') : t('wsReject')}?`)) return
    setBusy(r.id)
    const { error } = await supabase.rpc('decide_wholesale', { p_request: r.id, p_approve: approve })
    setBusy(null)
    if (error) toast(error.message, 'error'); else { toast(t('saved')); load() }
  }

  if (error) return <ErrorBox message={error} onRetry={load} />
  if (!s || !reqs) return <Skeleton className="h-96 rounded-3xl" />
  return (
    <div className="space-y-4">
      <section className="card space-y-3 p-4">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white"><Store className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-extrabold">{t('wsSettings')}</p>
            <Link to="/admin/customers" className="text-xs font-bold text-emerald-700 dark:text-emerald-400">{t('wsShops')}: <b dir="ltr">{shops}</b></Link>
          </div>
        </div>
        <div>
          <div>
            <label className="label" htmlFor="ws-min">{t('wsMinOrder')} (IQD)</label>
            <input id="ws-min" className="field" dir="ltr" inputMode="numeric" value={s.min} onChange={e => setS({ ...s, min: e.target.value.replace(/\D/g, '') })} />
          </div>
        </div>
        <p className="text-[11px] leading-5 text-2">{t('wsSettingsHint')}{Number(s.min) > 0 && <> · {t('wsMinOrder')}: <b dir="ltr">{money(Number(s.min), lang)}</b></>}</p>
        <button disabled={busy === 'settings'} onClick={saveSettings} className="btn btn-primary w-full">{busy === 'settings' ? <Spinner className="size-4" /> : <Save className="size-4" />}{t('save')}</button>
      </section>

      {/* shop prices are given by an admin only: Members → a member → "Make shop owner" */}
      <section className="card space-y-3 p-4">
        <p className="text-sm font-extrabold">{t('wsHowToGive')}</p>
        <p className="text-xs leading-6 text-2">{t('wsHowToGiveHint')}</p>
        <Link to="/admin/customers" className="btn min-h-12 w-full bg-emerald-600 text-sm text-white"><Store className="size-4" />{t('wsOpenMembers')}</Link>
      </section>

      {reqs.length > 0 && <h2 className="flex items-center gap-2 px-1 text-xs font-extrabold uppercase tracking-wide text-2"><Clock className="size-4" />{t('wsRequests')} <span dir="ltr">{reqs.length}</span></h2>}
      {reqs.length === 0 ? null : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {reqs.map(r => (
            <li key={r.id} className="card p-4">
              <p className="font-extrabold">{r.shop_name}</p>
              <p className="text-xs text-2">{r.profiles?.full_name || '—'}{r.city ? ` · ${r.city}` : ''} · {dateTime(r.created_at, lang)}</p>
              {r.profiles?.phone && <a href={`tel:+${r.profiles.phone}`} className="chip mt-2 min-h-9 surface-2 text-xs" dir="ltr"><Phone className="size-3.5" />+{r.profiles.phone}</a>}
              {r.note && <p dir="auto" className="mt-2 whitespace-pre-line rounded-2xl surface-2 p-3 text-sm">{r.note}</p>}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button disabled={!!busy} onClick={() => decide(r, true)} className="btn bg-emerald-600 text-white">{busy === r.id ? <Spinner className="size-4" /> : <Check className="size-4" />}{t('wsApprove')}</button>
                <button disabled={!!busy} onClick={() => decide(r, false)} className="btn surface-2 text-rose-600"><X className="size-4" />{t('wsReject')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
