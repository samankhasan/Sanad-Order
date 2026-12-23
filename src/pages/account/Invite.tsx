import { useCallback, useEffect, useState } from 'react'
import { Check, Copy, Gift, MessageCircle, Share2, UserPlus, Users } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { dateTime } from '../../lib/format'
import { inviteLink } from '../../lib/referral'
import { PageHeader, Skeleton, Spinner } from '../../components/ui'

interface Data {
  code: string | null; enabled: boolean; reward: string; invited_by: string | null; can_claim: boolean
  friends: { name: string; joined_at: string; rewarded: boolean }[]
}

/** Account → Invite friends: the member's code and link, the reward, the friends who joined, and (for a new member) a box for a friend's code. */
export default function Invite() {
  const { t, lang } = usePrefs()
  const toast = useToast()
  const [d, setD] = useState<Data | null>(null)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('my_referrals')
    if (error) { toast(error.message, 'error'); return }
    setD(data as Data)
  }, [toast])
  useEffect(() => { load() }, [load])

  if (!d) return <div><PageHeader back="/account" title={t('inviteFriends')} /><div className="page-narrow px-g space-y-3"><Skeleton className="h-64 rounded-3xl" /></div></div>

  const link = d.code ? inviteLink(d.code) : ''
  const text = `${t('inviteMessage')}\n${t('inviteCodeLabel')}: ${d.code}\n${link}`
  const whatsapp = () => window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener')
  const share = async () => { try { await navigator.share({ title: 'Sanad Order', text }) } catch { /* cancelled */ } }
  const copy = async () => { try { await navigator.clipboard.writeText(text); toast(t('linkCopied')) } catch { toast(link) } }

  async function claim() {
    if (!code.trim()) return
    setBusy(true)
    const { data, error } = await supabase.rpc('claim_referral', { p_code: code.trim() })
    setBusy(false)
    if (error) { toast(error.message, 'error'); return }
    const msg: Record<string, string> = { ok: t('inviteClaimOk'), invalid: t('inviteClaimInvalid'), self: t('inviteClaimSelf'), already: t('inviteClaimAlready'), too_late: t('inviteClaimLate'), off: t('inviteOff') }
    toast(msg[data as string] ?? String(data), data === 'ok' ? undefined : 'error')
    if (data === 'ok') { setCode(''); load() }
  }

  const rewarded = d.friends.filter(f => f.rewarded).length

  return (
    <div>
      <PageHeader back="/account" title={t('inviteFriends')} />
      <div className="page-narrow px-g space-y-4 pb-6">
        {/* hero: reward + code */}
        <section className="rise relative overflow-hidden rounded-[28px] bg-ink p-5 text-white shadow-lg dark:ring-1 dark:ring-white/10">
          <div className="pointer-events-none absolute -end-20 -top-16 size-56 rotate-45 rounded-[56px] opacity-40 blur-2xl sanad-stripe" />
          <div className="relative">
            <span className="grid size-12 place-items-center rounded-2xl bg-white/10"><Gift className="size-6 text-s-yellow" /></span>
            <h2 className="mt-3 text-xl font-black leading-snug">{t('inviteTitle')}</h2>
            <p className="mt-1 text-sm leading-6 text-white/75">{t('inviteHow')}</p>
            <p className="mt-3 inline-flex max-w-full items-center gap-2 rounded-2xl bg-white/10 px-3 py-2 text-sm font-extrabold">
              <Gift className="size-4 shrink-0 text-s-yellow" /><span className="truncate">{d.reward}</span>
            </p>
            {!d.enabled && <p className="mt-3 rounded-xl bg-amber-400/20 px-3 py-2 text-xs font-bold text-amber-200">{t('inviteOff')}</p>}
            <div className="mt-4 flex items-center gap-2 rounded-2xl bg-white p-2 text-ink">
              <span className="flex-1 text-center text-2xl font-black tracking-[0.3em]" dir="ltr">{d.code}</span>
              <button onClick={copy} aria-label={t('copyLink')} className="grid size-11 place-items-center rounded-xl bg-ink text-white"><Copy className="size-5" /></button>
            </div>
          </div>
          <div className="absolute inset-x-0 bottom-0 h-1.5 sanad-stripe" />
        </section>

        <div className="grid grid-cols-2 gap-2">
          <button onClick={whatsapp} disabled={!d.enabled} className="btn min-h-14 bg-[#25D366] text-white"><MessageCircle className="size-5" />WhatsApp</button>
          {'share' in navigator
            ? <button onClick={share} disabled={!d.enabled} className="btn btn-ghost min-h-14"><Share2 className="size-5" />{t('shareOther')}</button>
            : <button onClick={copy} disabled={!d.enabled} className="btn btn-ghost min-h-14"><Copy className="size-5" />{t('copyLink')}</button>}
        </div>

        {/* steps */}
        <section className="card space-y-3 p-4">
          {[t('inviteStep1'), t('inviteStep2'), t('inviteStep3')].map((s, i) => (
            <div key={i} className="flex items-center gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-xl surface-2 text-sm font-black">{i + 1}</span>
              <p className="text-sm font-semibold leading-6">{s}</p>
            </div>
          ))}
        </section>

        {/* a new member can still enter a friend's code */}
        {d.invited_by
          ? <p className="card flex items-center gap-3 p-4 text-sm font-bold"><Check className="size-5 shrink-0 text-emerald-500" />{t('invitedBy')} <b>{d.invited_by}</b></p>
          : d.can_claim && d.enabled && (
            <section className="card space-y-3 p-4">
              <p className="flex items-center gap-2 font-extrabold"><UserPlus className="size-5" />{t('inviteHaveCode')}</p>
              <div className="flex gap-2">
                <input className="field flex-1 text-center font-black uppercase tracking-[0.25em]" dir="ltr" maxLength={12} value={code}
                  onChange={e => setCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase())} placeholder="ABC123" aria-label={t('inviteCodeLabel')} />
                <button onClick={claim} disabled={busy || code.length < 4} className="btn btn-primary px-5">{busy ? <Spinner className="size-4" /> : t('inviteApply')}</button>
              </div>
            </section>
          )}

        {/* friends who joined */}
        <section className="card p-4">
          <div className="mb-3 flex items-center gap-2">
            <Users className="size-5" /><p className="flex-1 font-extrabold">{t('inviteFriendsJoined')}</p>
            <span className="chip surface-2" dir="ltr">{rewarded}/{d.friends.length}</span>
          </div>
          {d.friends.length === 0
            ? <p className="py-4 text-center text-sm text-2">{t('inviteNoFriends')}</p>
            : (
              <ul className="divide-y divide-[var(--border)]">
                {d.friends.map((f, i) => (
                  <li key={i} className="flex items-center gap-3 py-2.5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full surface-2 font-black">{f.name.slice(0, 1)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-bold">{f.name}</p>
                      <p className="text-[11px] text-2">{dateTime(f.joined_at, lang)}</p>
                    </div>
                    <span className={f.rewarded ? 'chip bg-emerald-500/15 text-emerald-700 dark:text-emerald-400' : 'chip surface-2 text-2'}>
                      {f.rewarded ? <><Gift className="size-3.5" />{t('inviteRewarded')}</> : t('inviteWaiting')}
                    </span>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>
    </div>
  )
}
