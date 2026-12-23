import { useCallback, useEffect, useState } from 'react'
import { Gift, Phone, Save, UserPlus } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { dateTime } from '../../lib/format'
import { ErrorBox, Skeleton, Spinner } from '../../components/ui'

interface Person { id: string; name: string | null; phone: string | null }
interface Row { referred_id: string; created_at: string; rewarded_at: string | null; order_no: number | null; referrer: Person; referred: Person }

/** Admin → Invite friends: turn the program on/off, set the reward both people get, and see who invited whom. */
export default function AdminReferrals() {
  const { t, lang } = usePrefs()
  const toast = useToast()
  const [s, setS] = useState<{ enabled: boolean; reward: string } | null>(null)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setError(null)
    const [a, b] = await Promise.all([
      supabase.from('shop_settings').select('referral_enabled, referral_reward').eq('id', 1).single(),
      supabase.rpc('admin_referrals')
    ])
    if (a.error || b.error) { setError((a.error || b.error)!.message); return }
    setS({ enabled: a.data.referral_enabled, reward: a.data.referral_reward })
    setRows((b.data as Row[]) ?? [])
  }, [])
  useEffect(() => { load() }, [load])

  async function save() {
    if (!s || !s.reward.trim()) return
    setBusy(true)
    const { error } = await supabase.from('shop_settings').update({ referral_enabled: s.enabled, referral_reward: s.reward.trim(), updated_at: new Date().toISOString() }).eq('id', 1)
    setBusy(false)
    if (error) toast(error.message, 'error'); else toast(t('saved'))
  }

  if (error) return <ErrorBox message={error} onRetry={load} />
  if (!s || !rows) return <div className="space-y-3"><Skeleton className="h-48 rounded-3xl" /><Skeleton className="h-32 rounded-3xl" /></div>

  const done = rows.filter(r => r.rewarded_at).length
  const who = (p: Person) => (
    <span className="min-w-0">
      <b className="block truncate text-sm">{p.name || '—'}</b>
      {p.phone && <a href={`tel:+${p.phone}`} className="inline-flex items-center gap-1 text-[11px] font-semibold text-2" dir="ltr"><Phone className="size-3" />+{p.phone}</a>}
    </span>
  )

  return (
    <div className="space-y-4">
      <section className="card space-y-4 p-4">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-rose-500 text-white"><Gift className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-extrabold">{t('inviteFriends')}</p>
            <p className="text-xs text-2">{t('refAdminHint')}</p>
          </div>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold">
            <input type="checkbox" className="size-5 accent-emerald-600" checked={s.enabled} onChange={e => setS({ ...s, enabled: e.target.checked })} />
            {t('refOn')}
          </label>
        </div>
        <div>
          <label className="label" htmlFor="ref-reward">{t('refReward')}</label>
          <input id="ref-reward" className="field" maxLength={120} value={s.reward} onChange={e => setS({ ...s, reward: e.target.value })} placeholder={t('refRewardPh')} />
          <p className="mt-1 text-[11px] leading-5 text-2">{t('refRewardHint')}</p>
        </div>
        <button disabled={busy || !s.reward.trim()} onClick={save} className="btn btn-primary w-full">{busy ? <Spinner className="size-4" /> : <Save className="size-4" />}{t('save')}</button>
      </section>

      <div className="grid grid-cols-2 gap-3">
        <div className="card p-4"><p className="text-xs font-semibold text-2">{t('refJoined')}</p><p className="text-2xl font-black" dir="ltr">{rows.length}</p></div>
        <div className="card p-4"><p className="text-xs font-semibold text-2">{t('inviteRewarded')}</p><p className="text-2xl font-black text-emerald-600" dir="ltr">{done}</p></div>
      </div>

      {rows.length === 0
        ? <p className="card p-8 text-center text-sm text-2"><UserPlus className="mx-auto mb-2 size-8 opacity-50" />{t('inviteNoFriends')}</p>
        : (
          <ul className="card divide-y divide-[var(--border)] overflow-hidden">
            {rows.map(r => (
              <li key={r.referred_id} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 p-4">
                {who(r.referrer)}
                <span className="text-center text-[10px] font-bold text-2">{t('refInvited')}<br />←</span>
                {who(r.referred)}
                <p className="col-span-3 flex flex-wrap items-center gap-2 text-[11px] text-2">
                  {dateTime(r.created_at, lang)}
                  <span className={r.rewarded_at ? 'chip bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' : 'chip surface-2'}>
                    {r.rewarded_at ? <>{t('inviteRewarded')}{r.order_no && <span dir="ltr"> · #{r.order_no}</span>}</> : t('inviteWaiting')}
                  </span>
                </p>
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}
