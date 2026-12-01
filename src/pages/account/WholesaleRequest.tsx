import { useEffect, useState } from 'react'
import { BadgeCheck, Clock, Send, Store, XCircle } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useAuth } from '../../context/AuthContext'
import { usePricing } from '../../context/PricingContext'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { placeLabel } from '../../lib/iraq'
import { PageHeader, Skeleton, Spinner } from '../../components/ui'

interface Req { id: string; shop_name: string; city: string | null; note: string | null; status: 'pending' | 'approved' | 'rejected'; created_at: string }

/** Account → "I'm a shop owner": a member asks for wholesale (shop) prices; an admin approves it. */
export default function WholesaleRequest() {
  const { t, lang } = usePrefs()
  const { profile, session } = useAuth()
  const { isWholesale } = usePricing()
  const toast = useToast()
  const [last, setLast] = useState<Req | null | undefined>(undefined)
  const [form, setForm] = useState({ shop_name: '', city: '', note: '' })
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setForm(f => ({ ...f, shop_name: f.shop_name || profile?.shop_name || '', city: f.city || placeLabel(profile?.city, lang) || profile?.city || '' }))
  }, [profile, lang])
  useEffect(() => {
    if (!session) return
    supabase.from('wholesale_requests').select('id, shop_name, city, note, status, created_at').eq('user_id', session.user.id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => setLast((data as Req) ?? null))
  }, [session])

  async function send(e: React.FormEvent) {
    e.preventDefault()
    if (!session || form.shop_name.trim().length < 2) return
    setBusy(true)
    const { data, error } = await supabase.from('wholesale_requests')
      .insert({ user_id: session.user.id, shop_name: form.shop_name.trim(), city: form.city.trim() || null, note: form.note.trim() || null })
      .select('id, shop_name, city, note, status, created_at').single()
    setBusy(false)
    if (error) { toast(/one_pending|duplicate/.test(error.message) ? t('wsPending') : error.message, 'error'); return }
    setLast(data as Req)
    toast(t('wsSent'))
  }

  return (
    <div>
      <PageHeader back title={t('wsTitle')} />
      <div className="page-narrow px-g space-y-4 pb-10">
        <section className="card overflow-hidden">
          <div className="flex items-center gap-3 bg-gradient-to-br from-emerald-600 to-teal-700 p-5 text-white">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/15"><Store className="size-7" /></span>
            <div className="min-w-0">
              <p className="text-lg font-black leading-tight">{t('wsHeadline')}</p>
              <p className="mt-1 text-sm leading-6 text-white/85">{t('wsIntro')}</p>
            </div>
          </div>
          <ul className="space-y-2 p-4 text-sm leading-6">
            <li className="flex gap-2"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />{t('wsPerk1')}</li>
            <li className="flex gap-2"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />{t('wsPerk3')}</li>
          </ul>
        </section>

        {isWholesale ? (
          <section className="card flex items-center gap-3 border-emerald-300 p-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-600 text-white"><BadgeCheck className="size-5" /></span>
            <p className="text-sm font-bold leading-6">{t('wsActive')}</p>
          </section>
        ) : last === undefined ? <Skeleton className="h-48 rounded-3xl" /> : last?.status === 'pending' ? (
          <section className="card flex items-center gap-3 border-amber-300 p-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-amber-500 text-white"><Clock className="size-5" /></span>
            <div className="min-w-0">
              <p className="text-sm font-extrabold">{t('wsPending')}</p>
              <p className="text-xs text-2">{last.shop_name}{last.city ? ` · ${last.city}` : ''}</p>
            </div>
          </section>
        ) : (
          <form onSubmit={send} className="card space-y-3 p-4">
            {last?.status === 'rejected' && (
              <p className="flex items-center gap-2 rounded-2xl bg-rose-50 p-3 text-xs font-bold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"><XCircle className="size-4 shrink-0" />{t('wsRejected')}</p>
            )}
            <div>
              <label className="label" htmlFor="ws-shop">{t('wsShopName')}</label>
              <input id="ws-shop" required minLength={2} maxLength={120} value={form.shop_name} onChange={e => setForm({ ...form, shop_name: e.target.value })} className="field" />
            </div>
            <div>
              <label className="label" htmlFor="ws-city">{t('city')}</label>
              <input id="ws-city" maxLength={80} value={form.city} onChange={e => setForm({ ...form, city: e.target.value })} className="field" />
            </div>
            <div>
              <label className="label" htmlFor="ws-note">{t('note')}</label>
              <textarea id="ws-note" rows={3} maxLength={500} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder={t('wsNoteHint')} className="field resize-none" />
            </div>
            <button disabled={busy || form.shop_name.trim().length < 2} className="btn w-full bg-emerald-600 py-4 text-base text-white">
              {busy ? <Spinner /> : <Send className="size-5 rtl:-scale-x-100" />}{t('wsSend')}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
