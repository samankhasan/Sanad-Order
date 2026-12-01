import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Banknote, BellOff, Bike, CheckCircle2, ChevronLeft, Clock, HandCoins, MapPin, Phone, Star, Timer, Users } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { placeLabel } from '../../lib/iraq'
import { cn, dateTime, money } from '../../lib/format'
import { EmptyState, ErrorBox, Sheet, Skeleton, Spinner, StatusBadge } from '../../components/ui'
import DriverReport from './DriverReport'
import { Stars } from '../../components/Stars'
import type { OrderStatus } from '../../lib/types'

interface Driver {
  id: string; full_name: string | null; phone: string | null; avatar_url: string | null; online: boolean; blocked: boolean
  cash: number; collected_total: number; settled_total: number; delivered: number; delivered_today: number; active: number
  avg_minutes: number | null; rating_avg: number | null; rating_count: number; last_seen: string | null; last_settled: string | null
  /** has at least one device registered for notifications */
  push: boolean
}
interface Detail {
  orders: { id: string; order_no: number; status: OrderStatus; total: number; collected: number | null; accepted_at: string | null; picked_up_at: string | null; delivered_at: string | null; customer: string | null; city: string | null; rating: { app: number; delivery: number; trust: number; comment: string | null } | null }[]
  settlements: { id: number; amount: number; note: string | null; created_at: string; by: string | null }[]
}

const Avatar = ({ d, size = 'size-14' }: { d: Pick<Driver, 'avatar_url' | 'online'>; size?: string }) => (
  <span className="relative shrink-0">
    {d.avatar_url ? <img src={d.avatar_url} alt="" className={cn(size, 'rounded-2xl object-cover')} /> : <span className={cn(size, 'grid place-items-center rounded-2xl bg-blue-600 text-white')}><Bike className="size-6" /></span>}
    <span className={cn('absolute -bottom-0.5 -end-0.5 size-4 rounded-full ring-2 ring-[var(--surface)]', d.online ? 'bg-emerald-500' : 'bg-gray-400')} />
  </span>
)

/** Admin → Drivers: how much cash each driver holds, how they work, and recording the cash they hand back. */
export default function AdminDrivers() {
  const { t, lang } = usePrefs()
  const { isAdmin } = useAuth()
  const [list, setList] = useState<Driver[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [settle, setSettle] = useState<Driver | null>(null)
  const [detail, setDetail] = useState<Driver | null>(null)
  const [view, setView] = useState<'list' | 'report'>('list')

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_drivers')
    if (error) { setError(error.message); return }
    setError(null); setList(data as Driver[])
  }, [])
  useEffect(() => {
    load()
    const ch = supabase.channel('admin-drivers').on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, () => load()).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [load])

  const totalCash = list?.reduce((s, d) => s + Number(d.cash), 0) ?? 0
  const onDuty = list?.filter(d => d.online && !d.blocked).length ?? 0
  const today = list?.reduce((s, d) => s + Number(d.delivered_today), 0) ?? 0

  return (
    <div className="space-y-4 pb-8">
      {/* drivers now · report for a period (with Excel) */}
      <div className="grid grid-cols-2 gap-1 rounded-2xl surface-2 p-1">
        {(['list', 'report'] as const).map(k => (
          <button key={k} onClick={() => setView(k)} className={cn('min-h-11 rounded-xl text-sm font-extrabold transition', view === k ? 'surface shadow' : 'text-2')}>{k === 'list' ? t('navDrivers') : t('drvTabReport')}</button>
        ))}
      </div>
      {view === 'report' ? <DriverReport /> : <>
      {/* totals */}
      <section className="grid grid-cols-3 gap-2">
        <div className="col-span-3 rounded-3xl bg-gradient-to-br from-amber-500 to-orange-600 p-4 text-white shadow-lg shadow-orange-500/20 sm:col-span-1">
          <HandCoins className="size-5 opacity-80" />
          <p className="mt-2 truncate text-2xl font-black tabular-nums" dir="ltr">{money(totalCash, lang)}</p>
          <p className="text-xs font-semibold opacity-85">{t('drvAllCash')}</p>
        </div>
        <div className="col-span-3 grid grid-cols-2 gap-2 sm:col-span-2">
          <div className="card p-4"><Users className="size-5 text-emerald-600" /><p className="mt-2 text-2xl font-black" dir="ltr">{onDuty}<span className="text-sm text-2">/{list?.length ?? 0}</span></p><p className="text-xs font-semibold text-2">{t('drvOnDutyCount')}</p></div>
          <div className="card p-4"><CheckCircle2 className="size-5 text-blue-600" /><p className="mt-2 text-2xl font-black" dir="ltr">{today}</p><p className="text-xs font-semibold text-2">{t('dlvTodayCount')}</p></div>
        </div>
      </section>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!list && !error && <Skeleton className="h-56 rounded-3xl" />}
      {list?.length === 0 && <EmptyState icon={<Bike className="size-9" />} title={t('navDrivers')} hint={t('drvNone')} />}

      <div className="grid gap-3 lg:grid-cols-2">
        {list?.map(d => {
          const tel = String(d.phone ?? '').replace(/\D/g, '')
          const owes = Number(d.cash) > 0
          return (
            <section key={d.id} className="card overflow-hidden">
              <div className="flex items-center gap-3 p-4">
                <Avatar d={d} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-extrabold">{d.full_name || '—'}</p>
                  <p className={cn('text-xs font-bold', d.online ? 'text-emerald-600' : 'text-2')}>{d.online ? t('drvOnline') : t('drvOffline')}
                    {d.last_seen && <span className="font-semibold text-2"> · <MapPin className="inline size-3" /> {dateTime(d.last_seen, lang)}</span>}</p>
                  {!d.push && <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-500/15 dark:text-rose-300"><BellOff className="size-3" />{t('drvNoPush')}</p>}
                </div>
                {tel && <a href={`tel:+${tel}`} aria-label={t('dlvCall')} className="grid size-11 shrink-0 place-items-center rounded-2xl bg-emerald-600 text-white"><Phone className="size-5" /></a>}
              </div>

              {/* cash on hand */}
              <div className={cn('mx-4 flex flex-wrap items-center gap-3 rounded-2xl p-3', owes ? 'bg-amber-50 text-amber-950 dark:bg-amber-500/10 dark:text-amber-100' : 'bg-emerald-50 text-emerald-900 dark:bg-emerald-500/10 dark:text-emerald-200')}>
                <Banknote className="size-6 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold opacity-80">{t('drvCash')}</p>
                  <p className="truncate text-xl font-black tabular-nums" dir="ltr">{money(Number(d.cash), lang)}</p>
                </div>
                {isAdmin && owes
                  ? <button onClick={() => setSettle(d)} className="btn min-h-12 w-full bg-amber-500 px-4 text-sm text-white sm:w-auto"><HandCoins className="size-4" />{t('drvSettle')}</button>
                  : !owes && <span className="chip shrink-0 bg-emerald-600 text-[11px] text-white"><CheckCircle2 className="size-3.5" />{t('drvZero')}</span>}
              </div>

              {/* how they work */}
              <dl className="grid grid-cols-4 gap-1 p-4 text-center">
                {[
                  [t('drvDelivered'), d.delivered, <CheckCircle2 key="a" className="mx-auto size-4 text-blue-600" />],
                  [t('drvToday'), d.delivered_today, <Clock key="b" className="mx-auto size-4 text-violet-600" />],
                  [`${t('drvAvgTime')} (${t('drvMin')})`, d.avg_minutes ?? '—', <Timer key="c" className="mx-auto size-4 text-orange-600" />],
                  [t('drvRating'), d.rating_count ? `${Number(d.rating_avg).toFixed(1)}` : '—', <Star key="d" className="mx-auto size-4 text-amber-500" fill="currentColor" />]
                ].map(([label, value, icon], i) => (
                  <div key={i} className="rounded-xl surface-2 px-1 py-2">
                    {icon}
                    <dd className="mt-1 truncate text-sm font-black" dir="ltr">{value}</dd>
                    <dt className="truncate text-[10px] font-semibold text-2">{label}</dt>
                  </div>
                ))}
              </dl>
              <div className="flex items-center justify-between gap-2 border-t border-theme px-4 py-2 text-[11px] text-2">
                <span>{t('drvTotalCollected')}: <b dir="ltr" className="text-[var(--text)]">{money(Number(d.collected_total), lang)}</b> · {t('drvTotalSettled')}: <b dir="ltr" className="text-[var(--text)]">{money(Number(d.settled_total), lang)}</b>{d.active > 0 && <> · {t('drvActive')}: <b>{d.active}</b></>}</span>
                <button onClick={() => setDetail(d)} className="flex shrink-0 items-center gap-1 py-2 font-extrabold text-[var(--primary)]">{t('drvDetails')}<ChevronLeft className="size-4 ltr:rotate-180" /></button>
              </div>
            </section>
          )
        })}
      </div>

      </>}
      <SettleSheet driver={settle} onClose={() => setSettle(null)} onDone={() => { setSettle(null); load() }} />
      <DetailSheet driver={detail} onClose={() => setDetail(null)} />
    </div>
  )
}

function SettleSheet({ driver, onClose, onDone }: { driver: Driver | null; onClose: () => void; onDone: () => void }) {
  const { t, lang } = usePrefs()
  const toast = useToast()
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (driver) { setAmount(String(Math.round(Number(driver.cash)))); setNote('') } }, [driver])
  const n = Number(amount || 0)
  const tooMuch = !!driver && n > Number(driver.cash)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!driver || n <= 0 || tooMuch) return
    setBusy(true)
    const { error } = await supabase.rpc('settle_driver', { p_driver: driver.id, p_amount: n, p_note: note })
    setBusy(false)
    if (error) { toast(error.message, 'error'); return }
    toast(t('drvSettleDone')); onDone()
  }

  return (
    <Sheet open={!!driver} onClose={onClose}>
      {driver && (
        <form onSubmit={save} className="space-y-4 p-5">
          <div className="flex items-center gap-3">
            <Avatar d={driver} size="size-12" />
            <div className="min-w-0"><p className="text-lg font-extrabold">{t('drvSettleTitle')}</p><p className="truncate text-sm text-2">{driver.full_name}</p></div>
          </div>
          <div className="rounded-2xl bg-amber-50 p-3 text-amber-950 dark:bg-amber-500/10 dark:text-amber-100">
            <p className="text-xs font-bold opacity-80">{t('drvCash')}</p>
            <p className="text-2xl font-black" dir="ltr">{money(Number(driver.cash), lang)}</p>
          </div>
          <label className="block"><span className="label">{t('drvSettleAmount')}</span>
            <input inputMode="numeric" dir="ltr" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d]/g, ''))} className={cn('field text-center text-2xl font-black tabular-nums', tooMuch && 'ring-2 ring-rose-500')} /></label>
          {tooMuch && <p className="text-xs font-bold text-rose-600">{t('drvSettleTooMuch')}</p>}
          <p className="text-center text-sm font-bold text-2">{t('drvCash')} → <b dir="ltr" className="text-[var(--text)]">{money(Math.max(0, Number(driver.cash) - n), lang)}</b></p>
          <input value={note} onChange={e => setNote(e.target.value.slice(0, 300))} placeholder={t('drvSettleNote')} className="field" />
          <button disabled={busy || n <= 0 || tooMuch} className="btn min-h-14 w-full bg-amber-500 text-base text-white">{busy ? <Spinner className="size-5" /> : <HandCoins className="size-5" />}{t('drvSettle')}</button>
        </form>
      )}
    </Sheet>
  )
}

function DetailSheet({ driver, onClose }: { driver: Driver | null; onClose: () => void }) {
  const { t, lang } = usePrefs()
  const [data, setData] = useState<Detail | null>(null)
  const [tab, setTab] = useState<'orders' | 'cash'>('orders')
  useEffect(() => {
    setData(null); setTab('orders')
    if (driver) supabase.rpc('admin_driver_detail', { p_driver: driver.id }).then(({ data }) => setData(data as Detail))
  }, [driver])

  return (
    <Sheet open={!!driver} onClose={onClose}>
      {driver && (
        <div className="p-5">
          <div className="mb-4 flex items-center gap-3">
            <Avatar d={driver} size="size-12" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-extrabold">{driver.full_name}</p>
              {driver.rating_count > 0 && <span className="flex items-center gap-1 text-xs font-bold"><Stars value={Number(driver.rating_avg)} /><span dir="ltr">({driver.rating_count})</span></span>}
            </div>
          </div>
          <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl surface-2 p-1">
            {(['orders', 'cash'] as const).map(k => (
              <button key={k} onClick={() => setTab(k)} className={cn('min-h-11 rounded-xl text-sm font-extrabold', tab === k ? 'surface shadow' : 'text-2')}>{k === 'orders' ? t('drvHistory') : t('drvSettlements')}</button>
            ))}
          </div>
          {!data && <Skeleton className="h-48 rounded-2xl" />}
          {data && tab === 'orders' && (data.orders.length === 0 ? <p className="py-10 text-center text-sm text-2">{t('drvNoHistory')}</p> : (
            <ul className="divide-y divide-[var(--border)]">
              {data.orders.map(o => (
                <li key={o.id}>
                  <Link to={`/orders/${o.id}`} className="flex items-start gap-3 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 text-sm font-bold"><span dir="ltr">#{o.order_no}</span><StatusBadge status={o.status} /></p>
                      <p className="truncate text-xs text-2">{[o.customer, placeLabel(o.city, lang)].filter(Boolean).join(' · ')}</p>
                      {o.delivered_at && <p className="text-[11px] text-2">{dateTime(o.delivered_at, lang)}{o.picked_up_at && ` · ${Math.max(1, Math.round((new Date(o.delivered_at).getTime() - new Date(o.picked_up_at).getTime()) / 60000))} ${t('drvMin')}`}</p>}
                      {o.rating && <span className="mt-0.5 flex items-center gap-1"><Stars value={(o.rating.delivery + o.rating.trust) / 2} />{o.rating.comment && <span className="truncate text-[11px] text-2">“{o.rating.comment}”</span>}</span>}
                    </div>
                    <div className="shrink-0 text-end">
                      <p className="text-sm font-black" dir="ltr">{o.collected != null ? money(Number(o.collected), lang) : '—'}</p>
                      <p className="text-[10px] text-2" dir="ltr">{money(Number(o.total), lang)}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ))}
          {data && tab === 'cash' && (data.settlements.length === 0 ? <p className="py-10 text-center text-sm text-2">{t('drvNoHistory')}</p> : (
            <ul className="divide-y divide-[var(--border)]">
              {data.settlements.map(s => (
                <li key={s.id} className="flex items-center gap-3 py-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"><HandCoins className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-black" dir="ltr">{money(Number(s.amount), lang)}</p>
                    <p className="truncate text-[11px] text-2">{dateTime(s.created_at, lang)}{s.by && ` · ${t('drvReceivedBy')}: ${s.by}`}</p>
                    {s.note && <p className="truncate text-xs">{s.note}</p>}
                  </div>
                </li>
              ))}
            </ul>
          ))}
        </div>
      )}
    </Sheet>
  )
}
