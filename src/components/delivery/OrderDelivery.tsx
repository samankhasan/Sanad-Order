import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Bike, CheckCircle2, Hourglass, MessageCircle, Phone, Radio, Send, UserMinus } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { notify } from '../../lib/push'
import { cn, dateTime, money } from '../../lib/format'
import { whatsappLink } from '../../lib/contact'
import { Skeleton, Spinner } from '../ui'
import { StarInput, Stars } from '../Stars'
import type { Order } from '../../lib/types'

const LiveMap = lazy(() => import('./LiveMap'))

interface DriverInfo {
  id: string; full_name: string | null; phone: string | null; avatar_url: string | null
  rating_avg: number | null; rating_count: number
  location: { lat: number; lng: number; heading: number | null; updated_at: string } | null
}
interface Rating { app_rating: number; delivery_rating: number; trust_rating: number; comment: string | null; created_at: string }

// "updated 14:05" (a clock time reads the same in Kurdish, Arabic and English)
const clock = (iso: string) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

/** The delivery part of an order: who the driver is (photo, name, phone, rating), where they are right now,
 *  the staff's "handed over" step, and — once delivered — the customer's rating of the delivery. */
export default function OrderDelivery({ order, staff, mine, onChanged }: { order: Order; staff: boolean; mine: boolean; onChanged: () => void }) {
  const { t, lang } = usePrefs()
  const toast = useToast()
  const [driver, setDriver] = useState<DriverInfo | null>(null)
  const [rating, setRating] = useState<Rating | null | undefined>(undefined)
  const [busy, setBusy] = useState<string | null>(null)
  const [form, setForm] = useState({ app: 0, delivery: 0, trust: 0, comment: '' })
  const [, tick] = useState(0)

  const live = order.status === 'on_the_way' || (staff && order.status === 'ready')
  const loadDriver = useCallback(async () => {
    if (!order.driver_id) { setDriver(null); return }
    const { data } = await supabase.rpc('order_driver', { p_order: order.id })
    setDriver((data as DriverInfo) ?? null)
  }, [order.id, order.driver_id])
  useEffect(() => {
    loadDriver()
    if (!live || !order.driver_id) return
    const iv = setInterval(() => { loadDriver(); tick(x => x + 1) }, 10000)
    return () => clearInterval(iv)
  }, [loadDriver, live, order.driver_id])

  useEffect(() => {
    if (order.status !== 'delivered') return
    supabase.from('delivery_ratings').select('app_rating, delivery_rating, trust_rating, comment, created_at').eq('order_id', order.id).maybeSingle()
      .then(({ data }) => setRating((data as Rating) ?? null))
  }, [order.id, order.status])

  async function handover() {
    setBusy('handover')
    const { error } = await supabase.rpc('confirm_pickup', { p_order: order.id })
    setBusy(null)
    if (error) { toast(error.message, 'error'); return }
    toast(t('saved')); notify({ action: 'order_status', order_id: order.id }); onChanged()
  }
  async function removeDriver() {
    if (!confirm(`${t('removeDriver')}?`)) return
    setBusy('remove')
    const { error } = await supabase.rpc('driver_release', { p_order: order.id })
    setBusy(null)
    if (error) { toast(error.message, 'error'); return }
    notify({ action: 'driver_released', order_id: order.id }); onChanged()
  }
  async function sendRating() {
    if (!form.app || !form.delivery || !form.trust) { toast(t('rateNeedAll'), 'error'); return }
    setBusy('rate')
    const { data, error } = await supabase.rpc('rate_delivery', { p_order: order.id, p_app: form.app, p_delivery: form.delivery, p_trust: form.trust, p_comment: form.comment })
    setBusy(null)
    if (error) { toast(error.message, 'error'); return }
    setRating(data as Rating); toast(t('rateThanks'))
  }

  const showsDelivery = ['ready', 'on_the_way', 'delivered'].includes(order.status)
  if (!showsDelivery) return null
  const tel = String(driver?.phone ?? '').replace(/\D/g, '')
  const dest = order.delivery?.lat != null && order.delivery?.lng != null ? { lat: order.delivery.lat, lng: order.delivery.lng } : null
  const loc = driver?.location
  const fresh = loc && Date.now() - new Date(loc.updated_at).getTime() < 120_000

  return (
    <>
      {/* no driver yet (staff) */}
      {staff && order.status === 'ready' && !order.driver_id && (
        <section className="no-print flex items-center gap-3 rounded-3xl bg-orange-50 p-4 text-orange-900 dark:bg-orange-500/10 dark:text-orange-200">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-orange-500 text-white"><Hourglass className="size-5" /></span>
          <p className="text-sm font-bold">{t('noDriverYet')}</p>
        </section>
      )}

      {/* the driver */}
      {order.driver_id && driver && (mine || staff) && order.status !== 'delivered' && (
        <section className="card no-print overflow-hidden">
          {order.status === 'on_the_way' || (staff && loc) ? (
            <div className="relative">
              {loc ? (
                <Suspense fallback={<Skeleton className="h-60 w-full rounded-none" />}>
                  <LiveMap driver={{ lat: loc.lat, lng: loc.lng }} dest={dest} photo={driver.avatar_url} className="h-60 w-full" />
                </Suspense>
              ) : <div className="grid h-40 place-items-center surface-2 text-sm font-semibold text-2">{t('locationWaiting')}</div>}
              {loc && (
                <span className={cn('absolute start-3 top-3 z-[500] flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-extrabold shadow', fresh ? 'bg-emerald-600 text-white' : 'bg-white text-gray-700')}>
                  <Radio className={cn('size-3.5', fresh && 'animate-pulse')} />{t('liveLocation')} · {t('updatedAgo')} <bdi dir="ltr">{clock(loc.updated_at)}</bdi>
                </span>
              )}
            </div>
          ) : null}
          <div className="flex items-center gap-3 p-4">
            {driver.avatar_url
              ? <img src={driver.avatar_url} alt="" className="size-14 shrink-0 rounded-2xl object-cover" />
              : <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-blue-600 text-white"><Bike className="size-7" /></span>}
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold text-2">{mine && !staff ? t('yourDriver') : t('driverLabel')}</p>
              <p className="truncate text-lg font-extrabold">{driver.full_name || '—'}</p>
              {driver.rating_count > 0
                ? <span className="flex items-center gap-1 text-xs font-bold"><Stars value={Number(driver.rating_avg)} /> <span dir="ltr">{Number(driver.rating_avg).toFixed(1)} ({driver.rating_count})</span></span>
                : tel && <p className="text-xs text-2" dir="ltr">+{tel}</p>}
            </div>
            {tel && <a href={`tel:+${tel}`} aria-label={t('dlvCall')} className="grid size-12 shrink-0 place-items-center rounded-2xl bg-emerald-600 text-white"><Phone className="size-5" /></a>}
            {tel && <a href={whatsappLink(tel, `Sanad Order #${order.order_no}`)} target="_blank" rel="noreferrer" aria-label="WhatsApp" className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[#25D366] text-white"><MessageCircle className="size-5" /></a>}
          </div>
          {staff && order.status === 'ready' && (
            <div className="space-y-2 border-t border-theme p-4">
              <p className="text-xs font-semibold text-2">✅ {t('driverComing')}{order.driver_accepted_at && ` · ${dateTime(order.driver_accepted_at, lang)}`}</p>
              <button disabled={!!busy} onClick={handover} className="btn min-h-13 w-full bg-blue-600 text-[15px] text-white">
                {busy === 'handover' ? <Spinner className="size-5" /> : <CheckCircle2 className="size-5" />}{t('confirmHandover')}
              </button>
              <p className="text-[11px] leading-5 text-2">{t('confirmHandoverHint')}</p>
              <button disabled={!!busy} onClick={removeDriver} className="btn btn-ghost min-h-11 w-full text-sm text-rose-600">{busy === 'remove' ? <Spinner className="size-4" /> : <UserMinus className="size-4" />}{t('removeDriver')}</button>
            </div>
          )}
        </section>
      )}

      {/* delivered: who brought it and what they collected */}
      {order.status === 'delivered' && order.driver_id && driver && (
        <section className="card flex items-center gap-3 p-4">
          {driver.avatar_url ? <img src={driver.avatar_url} alt="" className="size-11 shrink-0 rounded-xl object-cover" /> : <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-blue-600 text-white"><Bike className="size-5" /></span>}
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold text-2">{t('driverLabel')}</p>
            <p className="truncate font-extrabold">{driver.full_name || '—'}</p>
            {order.delivered_at && <p className="text-[11px] text-2">{dateTime(order.delivered_at, lang)}</p>}
          </div>
          {order.collected_amount != null && (
            <div className="shrink-0 text-end"><p className="text-[11px] font-bold text-2">{t('collected')}</p><p className="font-black" dir="ltr">{money(Number(order.collected_amount), lang)}</p></div>
          )}
        </section>
      )}

      {/* rating: the customer rates; staff see it */}
      {order.status === 'delivered' && rating !== undefined && (mine || (staff && rating)) && (
        rating ? (
          <section className="card no-print space-y-2 p-4">
            <p className="label !mb-1">{t('ratedDelivery')}</p>
            {([['rateApp', rating.app_rating], ['rateProcess', rating.delivery_rating], ['rateTrust', rating.trust_rating]] as const).map(([k, v]) => (
              <div key={k} className="flex items-center justify-between gap-2 text-sm"><span>{t(k)}</span><Stars value={v} size="size-4" /></div>
            ))}
            {rating.comment && <p className="rounded-2xl surface-2 p-3 text-sm">“{rating.comment}”</p>}
          </section>
        ) : mine && (
          <section className="no-print overflow-hidden rounded-3xl border-2 border-amber-300/60 bg-gradient-to-b from-amber-50 to-[var(--surface)] p-4 dark:border-amber-500/30 dark:from-amber-500/10">
            <p className="text-lg font-black">⭐ {t('rateDelivery')}</p>
            <p className="mb-3 text-xs text-2">{t('rateDeliveryHint')}</p>
            {([['app', 'rateApp'], ['delivery', 'rateProcess'], ['trust', 'rateTrust']] as const).map(([k, label]) => (
              <div key={k} className="mb-1">
                <p className="text-sm font-bold">{t(label)}</p>
                <StarInput value={form[k]} onChange={v => setForm({ ...form, [k]: v })} label={t(label)} disabled={!!busy} />
              </div>
            ))}
            <textarea value={form.comment} onChange={e => setForm({ ...form, comment: e.target.value.slice(0, 1000) })} rows={3} placeholder={t('rateComment')} className="field mt-2 min-h-24 py-3" />
            <button disabled={!!busy} onClick={sendRating} className="btn btn-primary mt-3 min-h-13 w-full">{busy === 'rate' ? <Spinner className="size-5" /> : <Send className="size-5" />}{t('rateSend')}</button>
          </section>
        )
      )}
    </>
  )
}
