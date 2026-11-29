import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { Banknote, Bike, CheckCircle2, Clock, LocateFixed, LocateOff, MapPin, MessageCircle, Moon, Navigation, Package, Phone, Power, Store, Undo2 } from 'lucide-react'
import { usePrefs } from '../context/PrefsContext'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { supabase } from '../lib/supabase'
import { notify } from '../lib/push'
import { placeLabel } from '../lib/iraq'
import { cn, dateTime, money } from '../lib/format'
import { ORDER_WHATSAPP, WAREHOUSE, whatsappLink } from '../lib/contact'
import { km, useShareLocation } from '../lib/driverLocation'
import { EmptyState, ErrorBox, PageHeader, PullToRefresh, Skeleton, Spinner } from '../components/ui'
import { Stars } from '../components/Stars'

const LiveMap = lazy(() => import('../components/delivery/LiveMap'))

interface Avail { id: string; order_no: number; total: number; items_count: number; ready_at: string | null; payment_status: string; city: string | null; area: string | null; lat: number | null; lng: number | null }
interface Mine extends Avail { status: 'ready' | 'on_the_way'; note: string | null; name: string | null; phone: string | null; details: string | null; label: string | null; driver_accepted_at: string | null; items: { name: string; size: string | null; qty: number }[] }
interface Done { id: string; order_no: number; total: number; collected: number | null; delivered_at: string; city: string | null; name: string | null; rating: { delivery: number; trust: number; comment: string | null } | null }
interface Board { available: Avail[]; mine: Mine[]; done: Done[] }

const directions = (o: { lat: number | null; lng: number | null; city: string | null; details?: string | null }) =>
  o.lat != null && o.lng != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${o.lat},${o.lng}&travelmode=driving`
    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([o.details, o.city, 'Iraq'].filter(Boolean).join(', '))}`

const fmtKm = (d: number) => d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1)} km`

/** Driver home: orders waiting for a driver (first to accept takes it), my deliveries, and history. */
export default function Delivery() {
  const { t, lang } = usePrefs()
  const { profile } = useAuth()
  const toast = useToast()
  const [board, setBoard] = useState<Board | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'available' | 'mine' | 'done'>('available')
  const [busy, setBusy] = useState<string | null>(null)
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  // on/off duty and the cash this driver holds (not yet handed to the company)
  const [status, setStatus] = useState<{ online: boolean; cash: number } | null>(null)

  const load = useCallback(async () => {
    const [{ data, error }, st] = await Promise.all([supabase.rpc('driver_board'), supabase.rpc('driver_status')])
    if (error) { setError(error.message); return }
    setError(null); setBoard(data as Board)
    if (st.data) setStatus(st.data as { online: boolean; cash: number })
  }, [])
  useEffect(() => {
    load()
    const ch = supabase.channel('driver-board').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => load()).subscribe()
    const iv = setInterval(load, 30000)
    return () => { supabase.removeChannel(ch); clearInterval(iv) }
  }, [load])
  // open on "Mine" when there is something to do
  useEffect(() => { if (board?.mine.length && tab === 'available' && !board.available.length) setTab('mine') }, [board]) // eslint-disable-line react-hooks/exhaustive-deps

  const { state: share, pos } = useShareLocation(!!board?.mine.length)

  async function toggleDuty() {
    if (!status) return
    setBusy('duty')
    const { error } = await supabase.rpc('driver_set_online', { p_online: !status.online })
    setBusy(null)
    if (error) { toast(error.message, 'error'); return }
    setStatus({ ...status, online: !status.online })
  }

  async function accept(o: Avail) {
    setBusy(o.id)
    const { error } = await supabase.rpc('driver_accept', { p_order: o.id })
    setBusy(null)
    if (error) { toast(/already_taken/.test(error.message) ? t('dlvTaken') : error.message, 'error'); load(); return }
    toast(t('dlvAccepted'))
    notify({ action: 'driver_accepted', order_id: o.id })
    setTab('mine'); load()
  }
  // picked up at the warehouse → on the way (the customer starts seeing the driver live)
  async function startDelivery(o: Mine) {
    if (!confirm(`#${o.order_no}\n${t('dlvStartConfirm')}`)) return
    setBusy(o.id)
    const { error } = await supabase.rpc('driver_start_delivery', { p_order: o.id })
    setBusy(null)
    if (error) { toast(error.message, 'error'); return }
    toast(t('dlvStarted'))
    notify({ action: 'order_status', order_id: o.id })
    load()
  }

  async function release(o: Mine) {
    if (!confirm(t('dlvReleaseConfirm'))) return
    setBusy(o.id)
    const { error } = await supabase.rpc('driver_release', { p_order: o.id })
    setBusy(null)
    if (error) { toast(error.message, 'error'); return }
    notify({ action: 'driver_released', order_id: o.id })
    load()
  }
  async function complete(o: Mine) {
    const raw = amounts[o.id] ?? (o.payment_status === 'paid' ? '0' : String(Math.round(o.total)))
    const amount = Number(raw.replace(/[^\d.]/g, ''))
    if (!Number.isFinite(amount) || amount < 0) return
    const differs = o.payment_status !== 'paid' && amount !== Math.round(o.total)
    if (!confirm(`${t('dlvCompleteConfirm')}: ${money(amount, lang)}${differs ? `\n⚠️ ${t('dlvAmountDiffers')} (${money(o.total, lang)})` : ''}`)) return
    setBusy(o.id)
    const { error } = await supabase.rpc('driver_complete', { p_order: o.id, p_amount: amount })
    setBusy(null)
    if (error) { toast(error.message, 'error'); return }
    toast(t('dlvDoneToast'))
    notify({ action: 'driver_delivered', order_id: o.id })
    setTab('done'); load()
  }

  const today = useMemo(() => {
    const d0 = new Date(); d0.setHours(0, 0, 0, 0)
    return board?.done.filter(d => new Date(d.delivered_at) >= d0).length ?? 0
  }, [board])
  const online = status?.online ?? true

  const tabs = [
    { k: 'available' as const, label: t('dlvAvailable'), n: board?.available.length ?? 0 },
    { k: 'mine' as const, label: t('dlvMine'), n: board?.mine.length ?? 0 },
    { k: 'done' as const, label: t('dlvDone'), n: 0 }
  ]

  return (
    <div>
      <PageHeader title={t('navDelivery')} subtitle={profile?.full_name ?? undefined}
        right={profile?.avatar_url ? <img src={profile.avatar_url} alt="" className="size-10 rounded-full object-cover" /> : <span className="grid size-10 place-items-center rounded-full bg-blue-600 text-white"><Bike className="size-5" /></span>} />
      <PullToRefresh onRefresh={load}>
        <div className="page-narrow px-g space-y-4 pb-6">
          {/* on / off duty: off = no new-order alerts, waiting list hidden */}
          <button onClick={toggleDuty} disabled={!status || busy === 'duty'} aria-pressed={online}
            className={cn('flex w-full items-center gap-3 rounded-3xl p-4 text-start transition active:scale-[.99]', online ? 'bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200' : 'surface-2 text-2')}>
            <span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl text-white', online ? 'bg-emerald-500' : 'bg-gray-400 dark:bg-gray-600')}>
              {busy === 'duty' ? <Spinner className="size-5" /> : online ? <Power className="size-6" /> : <Moon className="size-6" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-extrabold">{online ? t('dlvOnDuty') : t('dlvOffDuty')}</span>
              {!online && <span className="block text-xs font-semibold">{t('dlvOffHint')}</span>}
            </span>
            <span className={cn('relative h-8 w-14 shrink-0 rounded-full transition', online ? 'bg-emerald-500' : 'bg-gray-300 dark:bg-gray-600')}>
              <span className={cn('absolute top-1 size-6 rounded-full bg-white shadow transition-all', online ? 'start-7' : 'start-1')} />
            </span>
          </button>

          {/* today */}
          <section className="grid grid-cols-2 gap-3">
            <div className="rounded-3xl bg-gradient-to-br from-blue-600 to-indigo-700 p-4 text-white shadow-lg shadow-blue-600/20">
              <CheckCircle2 className="size-5 opacity-80" />
              <p className="mt-2 text-2xl font-black tabular-nums" dir="ltr">{today}</p>
              <p className="text-xs font-semibold opacity-80">{t('dlvTodayCount')}</p>
            </div>
            <div className="rounded-3xl bg-gradient-to-br from-emerald-500 to-teal-600 p-4 text-white shadow-lg shadow-emerald-600/20">
              <Banknote className="size-5 opacity-80" />
              <p className="mt-2 truncate text-xl font-black tabular-nums" dir="ltr">{money(Number(status?.cash ?? 0), lang)}</p>
              <p className="text-xs font-semibold opacity-80">{t('dlvCashOnHand')}</p>
            </div>
          </section>

          {/* tabs */}
          <div role="tablist" className="relative grid grid-cols-3 rounded-2xl surface-2 p-1">
            <span aria-hidden className="absolute inset-y-1 rounded-xl bg-[var(--surface)] shadow-sm transition-[inset-inline-start] duration-300"
              style={{ width: 'calc((100% - 0.5rem) / 3)', insetInlineStart: `calc(0.25rem + ${tabs.findIndex(x => x.k === tab)} * (100% - 0.5rem) / 3)` }} />
            {tabs.map(x => (
              <button key={x.k} role="tab" aria-selected={tab === x.k} onClick={() => setTab(x.k)}
                className={cn('relative z-10 flex min-h-12 items-center justify-center gap-1.5 rounded-xl text-sm font-extrabold transition-colors', tab === x.k ? 'text-[var(--text)]' : 'text-2')}>
                {x.label}
                {x.n > 0 && <span className={cn('grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-black text-white', x.k === 'available' ? 'bg-s-red' : 'bg-blue-600')} dir="ltr">{x.n}</span>}
              </button>
            ))}
          </div>

          {error && <ErrorBox message={error} onRetry={load} />}
          {!board && !error && <div className="space-y-3"><Skeleton className="h-40 rounded-3xl" /><Skeleton className="h-40 rounded-3xl" /></div>}

          {/* waiting for a driver */}
          {board && tab === 'available' && !online && <EmptyState icon={<Moon className="size-9" />} title={t('dlvOffDuty')} hint={t('dlvOffHint')} />}
          {board && tab === 'available' && online && (board.available.length === 0
            ? <EmptyState icon={<Package className="size-9" />} title={t('dlvAvailable')} hint={t('dlvEmptyAvailable')} />
            : <ul className="space-y-3">
              {board.available.map(o => {
                // first to the warehouse, then from the warehouse to the customer
                const toWh = pos ? km(pos, WAREHOUSE) : null
                const trip = o.lat != null && o.lng != null ? km(WAREHOUSE, { lat: o.lat, lng: o.lng }) : null
                return (
                  <li key={o.id} className="card rise overflow-hidden">
                    <div className="flex items-start gap-3 p-4">
                      <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300"><Package className="size-6" /></span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-lg font-black" dir="ltr">#{o.order_no}</p>
                          {o.ready_at && <span className="flex items-center gap-1 text-[11px] font-semibold text-2"><Clock className="size-3.5" />{dateTime(o.ready_at, lang)}</span>}
                        </div>
                        <p className="mt-0.5 flex items-center gap-1.5 text-sm font-bold"><MapPin className="size-4 shrink-0 text-2" /><span className="truncate">{[placeLabel(o.city, lang), o.area].filter(Boolean).join(' — ') || '—'}</span></p>
                        <div className="mt-2 flex flex-wrap gap-2 text-xs">
                          <span className="chip surface-2">{o.items_count} {t('dlvItems')}</span>
                          {toWh != null && <span className="chip bg-orange-50 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300"><Store className="size-3.5" /><b dir="ltr">{fmtKm(toWh)}</b> {t('dlvToWarehouseDist')}</span>}
                          {trip != null && <span className="chip bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300"><Navigation className="size-3.5" /><b dir="ltr">{fmtKm(trip)}</b> {t('dlvFromWarehouse')}</span>}
                          <span className={cn('chip', o.payment_status === 'paid' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300')}>
                            {o.payment_status === 'paid' ? t('dlvAlreadyPaid') : <>{t('dlvToCollect')}: <b dir="ltr">{money(o.total, lang)}</b></>}
                          </span>
                        </div>
                      </div>
                    </div>
                    <button disabled={!!busy} onClick={() => accept(o)} className="btn min-h-14 w-full rounded-none bg-blue-600 text-base text-white">
                      {busy === o.id ? <Spinner className="size-5" /> : <Bike className="size-5" />}{t('dlvAccept')}
                    </button>
                  </li>
                )
              })}
            </ul>)}

          {/* my deliveries */}
          {board && tab === 'mine' && (board.mine.length === 0
            ? <EmptyState icon={<Bike className="size-9" />} title={t('dlvMine')} hint={t('dlvEmptyMine')} />
            : <div className="space-y-4">
              {/* location sharing status */}
              <p className={cn('flex items-start gap-2 rounded-2xl p-3 text-xs font-bold leading-5',
                share === 'on' ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-amber-50 text-amber-900 dark:bg-amber-500/10 dark:text-amber-200')}>
                {share === 'on' ? <LocateFixed className="mt-0.5 size-4 shrink-0" /> : <LocateOff className="mt-0.5 size-4 shrink-0" />}
                <span>{share === 'on' ? t('dlvSharing') : t('dlvLocationOff')}<span className="block font-semibold opacity-80">{t('dlvKeepOpen')}</span></span>
              </p>
              {board.mine.map(o => {
                const dest = o.lat != null && o.lng != null ? { lat: o.lat, lng: o.lng } : null
                const tel = String(o.phone ?? '').replace(/\D/g, '')
                const onWay = o.status === 'on_the_way'
                const amount = amounts[o.id] ?? (o.payment_status === 'paid' ? '0' : String(Math.round(o.total)))
                return (
                  <section key={o.id} className="card rise overflow-hidden">
                    <div className={cn('flex items-center justify-between gap-2 px-4 py-3 text-white', onWay ? 'bg-blue-600' : 'bg-orange-500')}>
                      <p className="text-lg font-black" dir="ltr">#{o.order_no}</p>
                      <span className="flex items-center gap-1.5 text-sm font-extrabold">{onWay ? <Navigation className="size-4" /> : <Store className="size-4" />}{onWay ? t('dlvOnTheWay') : t('dlvToWarehouse')}</span>
                    </div>

                    {/* step 1: to the warehouse · step 2: to the customer */}
                    <Suspense fallback={<Skeleton className="h-56 w-full rounded-none" />}>
                      <LiveMap key={onWay ? 'c' : 'w'} driver={pos} dest={onWay ? dest : WAREHOUSE} destKind={onWay ? 'customer' : 'warehouse'} photo={profile?.avatar_url} className="h-56 w-full" />
                    </Suspense>

                    {!onWay && (
                      <div className="space-y-3 border-b border-theme p-4">
                        <p className="flex items-start gap-2 rounded-2xl bg-orange-50 p-3 text-sm font-semibold leading-6 text-orange-900 dark:bg-orange-500/10 dark:text-orange-200"><Store className="mt-1 size-4 shrink-0" />{t('dlvGoPickup')}</p>
                        <div className="grid grid-cols-2 gap-2">
                          <a href={directions({ ...WAREHOUSE, city: null })} target="_blank" rel="noreferrer" className="btn min-h-12 bg-orange-500 text-sm text-white"><Navigation className="size-4" />{t('dlvToWarehouse')}</a>
                          <a href={`tel:+${ORDER_WHATSAPP.e164}`} className="btn btn-ghost min-h-12 text-sm"><Phone className="size-4" />{t('dlvWarehouse')}</a>
                        </div>
                        <button disabled={!!busy} onClick={() => startDelivery(o)} className="btn min-h-14 w-full bg-blue-600 text-base text-white">
                          {busy === o.id ? <Spinner className="size-5" /> : <Package className="size-5" />}{t('dlvStart')}
                        </button>
                      </div>
                    )}

                    <div className="space-y-3 p-4">
                      <div className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-extrabold">{o.name || '—'}</p>
                          <p className="text-sm text-2"><span className="font-bold text-[var(--text)]">{placeLabel(o.city, lang)}</span>{o.details && ` — ${o.details}`}</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <a href={tel ? `tel:+${tel}` : undefined} className="btn btn-ghost min-h-12 flex-col gap-0.5 text-[11px]"><Phone className="size-5" />{t('dlvCall')}</a>
                        <a href={tel ? whatsappLink(tel, `Sanad Order #${o.order_no}`) : undefined} target="_blank" rel="noreferrer" className="btn btn-ghost min-h-12 flex-col gap-0.5 text-[11px]"><MessageCircle className="size-5 text-[#25D366]" />WhatsApp</a>
                        <a href={directions(o)} target="_blank" rel="noreferrer" className="btn min-h-12 flex-col gap-0.5 bg-blue-600 text-[11px] text-white"><Navigation className="size-5" />{t('dlvNavigate')}</a>
                      </div>

                      <ul className="rounded-2xl surface-2 p-3 text-sm">
                        {o.items.map((i, k) => <li key={k} className="flex justify-between gap-2 py-0.5"><span className="min-w-0 truncate">{i.name}{i.size ? ` (${i.size})` : ''}</span><b dir="ltr">×{i.qty}</b></li>)}
                      </ul>
                      {o.note && <p className="rounded-2xl surface-2 p-3 text-sm">📝 {o.note}</p>}

                      {onWay ? (
                        <div className="space-y-2 rounded-2xl border-2 border-emerald-500/40 p-3">
                          <div className="flex items-center justify-between text-sm">
                            <span className="font-bold">{o.payment_status === 'paid' ? t('dlvAlreadyPaid') : t('dlvToCollect')}</span>
                            <b className="text-lg" dir="ltr">{money(o.payment_status === 'paid' ? 0 : o.total, lang)}</b>
                          </div>
                          <label className="block">
                            <span className="label">{t('dlvCollect')}</span>
                            <input inputMode="numeric" dir="ltr" value={amount} onChange={e => setAmounts({ ...amounts, [o.id]: e.target.value.replace(/[^\d]/g, '') })} className="field text-center text-xl font-black tabular-nums" />
                          </label>
                          <button disabled={!!busy || amount === ''} onClick={() => complete(o)} className="btn min-h-14 w-full bg-emerald-600 text-base text-white">
                            {busy === o.id ? <Spinner className="size-5" /> : <CheckCircle2 className="size-5" />}{t('dlvComplete')}
                          </button>
                        </div>
                      ) : (
                        <button disabled={!!busy} onClick={() => release(o)} className="btn btn-ghost min-h-12 w-full text-sm text-rose-600">{busy === o.id ? <Spinner className="size-4" /> : <Undo2 className="size-4" />}{t('dlvRelease')}</button>
                      )}
                    </div>
                  </section>
                )
              })}
            </div>)}

          {/* history */}
          {board && tab === 'done' && (board.done.length === 0
            ? <EmptyState icon={<CheckCircle2 className="size-9" />} title={t('dlvDone')} hint={t('dlvEmptyDone')} />
            : <ul className="card divide-y divide-[var(--border)] overflow-hidden">
              {board.done.map(d => (
                <li key={d.id} className="flex items-center gap-3 p-3">
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"><CheckCircle2 className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold"><span dir="ltr">#{d.order_no}</span> · {d.name || placeLabel(d.city, lang)}</p>
                    <p className="text-[11px] text-2">{dateTime(d.delivered_at, lang)}</p>
                    {d.rating && <span className="mt-0.5 flex items-center gap-1"><Stars value={(d.rating.delivery + d.rating.trust) / 2} />{d.rating.comment && <span className="truncate text-[11px] text-2">“{d.rating.comment}”</span>}</span>}
                  </div>
                  <div className="shrink-0 text-end">
                    <p className="text-sm font-black" dir="ltr">{money(Number(d.collected ?? 0), lang)}</p>
                    <p className="text-[10px] font-semibold text-2">{t('collected')}</p>
                  </div>
                </li>
              ))}
            </ul>)}
        </div>
      </PullToRefresh>
    </div>
  )
}
