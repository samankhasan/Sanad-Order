import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bike, CalendarDays, CheckCircle2, Clock, MessageCircle, PackageX, Star, Users } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useCategories } from '../../lib/data'
import { supabase } from '../../lib/supabase'
import { ErrorBox, Skeleton, StatusBadge } from '../../components/ui'
import { dateTime, money } from '../../lib/format'
import type { Order, OrderItem } from '../../lib/types'
import VisitorStats from './VisitorStats'
import { placeLabel } from '../../lib/iraq'

const DAY = 864e5

export default function AdminDashboard() {
  const { t, lang, catName } = usePrefs()
  const { categories } = useCategories()
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [items, setItems] = useState<OrderItem[]>([])
  const [customers, setCustomers] = useState(0)
  const [openMsgs, setOpenMsgs] = useState(0)
  const [outStock, setOutStock] = useState(0)
  const [drivers, setDrivers] = useState<{ id: string; name: string; avg: number; count: number }[]>([])
  const [error, setError] = useState<string | null>(null)

  async function load() {
    const since = new Date(); since.setDate(1); since.setHours(0, 0, 0, 0)
    const [o, it, c, m, p, r, d] = await Promise.all([
      supabase.from('orders').select('*, profiles!orders_user_id_fkey(full_name, phone, shop_name, city, address, username)').order('created_at', { ascending: false }).limit(500),
      supabase.from('order_items').select('*, orders!inner(status, created_at)').gte('orders.created_at', since.toISOString()).neq('orders.status', 'cancelled').limit(5000),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'customer'),
      supabase.from('support_messages').select('id', { count: 'exact', head: true }).eq('status', 'open').is('reply', null),
      supabase.from('products').select('id', { count: 'exact', head: true }).eq('is_active', true).eq('in_stock', false),
      supabase.from('delivery_ratings').select('driver_id, delivery_rating, trust_rating').not('driver_id', 'is', null).limit(5000),
      supabase.from('profiles').select('id, full_name').eq('role', 'driver')
    ])
    if (o.error) { setError(o.error.message); return }
    setOrders(o.data as Order[]); setItems((it.data as OrderItem[]) ?? []); setCustomers(c.count ?? 0)
    setOpenMsgs(m.count ?? 0); setOutStock(p.count ?? 0)
    // drivers ranked by their customers' delivery + honesty ratings
    const names = new Map(((d.data as { id: string; full_name: string | null }[]) ?? []).map(x => [x.id, x.full_name || '—']))
    const agg: Record<string, { s: number; n: number }> = {}
    ;((r.data as { driver_id: string; delivery_rating: number; trust_rating: number }[]) ?? []).forEach(x => {
      const a = (agg[x.driver_id] ??= { s: 0, n: 0 }); a.s += (x.delivery_rating + x.trust_rating) / 2; a.n++
    })
    setDrivers(Object.entries(agg).map(([id, a]) => ({ id, name: names.get(id) ?? '—', avg: a.s / a.n, count: a.n })).sort((a, b) => b.avg - a.avg || b.count - a.count).slice(0, 5))
  }
  useEffect(() => {
    load()
    const ch = supabase.channel('admin-orders').on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, load).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [])

  const stats = useMemo(() => {
    if (!orders) return null
    const now = new Date()
    const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
    const live = orders.filter(o => o.status !== 'cancelled')
    const week = Array.from({ length: 7 }, (_, i) => {
      const from = startToday - (6 - i) * DAY
      const sum = live.filter(o => { const t0 = new Date(o.created_at).getTime(); return t0 >= from && t0 < from + DAY }).reduce((s, o) => s + Number(o.total), 0)
      return { day: new Date(from), sum }
    })
    return {
      today: orders.filter(o => new Date(o.created_at).getTime() >= startToday).length,
      todayRevenue: week[6].sum,
      pending: orders.filter(o => o.status === 'pending').length,
      noDriver: orders.filter(o => ['confirmed', 'preparing', 'ready'].includes(o.status) && !o.driver_id).length,
      revenue: live.filter(o => { const d = new Date(o.created_at); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear() }).reduce((s, o) => s + Number(o.total), 0),
      week, weekMax: Math.max(1, ...week.map(w => w.sum))
    }
  }, [orders])

  const byBrand = useMemo(() => {
    const m: Record<string, number> = {}
    items.forEach(i => { if (i.category_id) m[i.category_id] = (m[i.category_id] || 0) + Number(i.line_total) })
    const max = Math.max(1, ...Object.values(m))
    return (categories ?? []).map(c => ({ c, v: m[c.id] || 0, pct: ((m[c.id] || 0) / max) * 100 }))
  }, [items, categories])

  const top = useMemo(() => {
    const m: Record<string, { name: string; qty: number }> = {}
    items.forEach(i => { const k = i.product_id || i.product_name; m[k] = { name: i.product_name, qty: (m[k]?.qty || 0) + i.quantity } })
    return Object.values(m).sort((a, b) => b.qty - a.qty).slice(0, 5)
  }, [items])

  if (error) return <ErrorBox message={error} onRetry={load} />
  if (!stats) return <div className="grid grid-cols-2 gap-3">{[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-28 rounded-3xl" />)}</div>

  // what needs the admin right now
  const tasks = [
    { n: stats.pending, label: t('dashTaskPending'), hint: t('dashTaskPendingHint'), to: '/admin/orders', icon: Clock, tone: 'bg-amber-500' },
    { n: stats.noDriver, label: t('dashTaskNoDriver'), hint: t('dashTaskNoDriverHint'), to: '/admin/orders', icon: Bike, tone: 'bg-rose-500' },
    { n: openMsgs, label: t('dashTaskMessages'), hint: t('dashTaskMessagesHint'), to: '/admin/support', icon: MessageCircle, tone: 'bg-sky-500' },
    { n: outStock, label: t('dashTaskStock'), hint: t('dashTaskStockHint'), to: '/admin/products', icon: PackageX, tone: 'bg-violet-500' }
  ].filter(x => x.n > 0)

  const tiles = [
    { icon: CalendarDays, label: t('todayOrders'), value: String(stats.today), color: '#0284d6' },
    { icon: Clock, label: t('pendingOrders'), value: String(stats.pending), color: '#f59e0b' },
    { icon: Users, label: t('customers'), value: String(customers), color: '#7b1b6a' },
    { icon: Star, label: t('dashAvgOrder'), value: money(Math.round(stats.revenue / Math.max(1, orders!.filter(o => o.status !== 'cancelled' && new Date(o.created_at).getMonth() === new Date().getMonth()).length)), lang), color: '#4fa62f' }
  ]
  const wd = (d: Date) => lang === 'en' ? d.toLocaleDateString('en', { weekday: 'short' }) : String(d.getDate())

  return (
    <div className="space-y-5">
      {/* ===== needs attention ===== */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-black">{tasks.length ? t('dashNeedsYou').replace('{n}', String(tasks.length)) : t('dashAllDone')}</h2>
          <span className="text-xs font-semibold text-2">{dateTime(new Date().toISOString(), lang)}</span>
        </div>
        {tasks.length === 0 ? (
          <div className="card flex items-center gap-3 p-4">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-emerald-500 text-white"><CheckCircle2 className="size-6" /></span>
            <p className="text-sm font-bold">{t('dashAllDoneHint')}</p>
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {tasks.map((x, i) => (
              <Link key={x.label} to={x.to} className="rise card flex items-center gap-3 p-3.5 transition active:scale-[.99]" style={{ animationDelay: `${i * 50}ms` }}>
                <span className={`grid size-11 shrink-0 place-items-center rounded-2xl text-lg font-black text-white ${x.tone}`} dir="ltr">{x.n}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-extrabold">{x.label}</p>
                  <p className="truncate text-xs text-2">{x.hint}</p>
                </div>
                <span className="shrink-0 rounded-xl bg-[var(--primary)] px-3 py-1.5 text-xs font-black text-[var(--on-primary)]">{t('dashOpen')}</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* ===== revenue card ===== */}
      <section className="relative overflow-hidden rounded-[28px] bg-ink p-5 text-white shadow-lg dark:ring-1 dark:ring-white/10">
        <div className="pointer-events-none absolute -end-24 -top-20 size-64 rotate-45 rounded-[60px] opacity-30 blur-3xl sanad-stripe" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-white/60">{t('dashRevenueMonth')}</p>
            <p className="mt-1 text-3xl font-black" dir="ltr">{money(stats.revenue, lang)}</p>
            <p className="mt-1 text-xs font-semibold text-white/70">{t('dashToday')}: <b dir="ltr">{money(stats.todayRevenue, lang)}</b> · {stats.today} {t('dashOrdersWord')}</p>
          </div>
          <div className="flex h-24 items-end gap-1.5" dir="ltr" aria-label={t('dashLast7')}>
            {stats.week.map((w, i) => (
              <div key={i} className="flex flex-col items-center gap-1">
                <div className={`w-6 rounded-md ${i === 6 ? 'bg-s-yellow' : 'bg-sky-400/80'}`} style={{ height: `${Math.max(4, (w.sum / stats.weekMax) * 72)}px` }} title={money(w.sum, lang)} />
                <span className="text-[9px] font-bold text-white/50">{wd(w.day)}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="absolute inset-x-0 bottom-0 h-1.5 sanad-stripe" />
      </section>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((x, i) => (
          <div key={x.label} className="rise card p-4" style={{ animationDelay: `${i * 50}ms` }}>
            <div className="mb-3 grid size-10 place-items-center rounded-2xl text-white" style={{ background: x.color }}><x.icon className="size-5" /></div>
            <p className="text-xs font-semibold text-2">{x.label}</p>
            <p className="mt-0.5 truncate text-xl font-black" dir="ltr">{x.value}</p>
          </div>
        ))}
      </div>

      <VisitorStats />

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card p-5">
          <h2 className="mb-4 font-extrabold">{t('byBrand')} · <span className="text-2">{t('revenueMonth')}</span></h2>
          <div className="space-y-3">
            {byBrand.map(({ c, v, pct }) => (
              <div key={c.id}>
                <div className="mb-1 flex justify-between text-sm"><span className="font-bold">{catName(c)}</span><span className="font-semibold text-2" dir="ltr">{money(v, lang)}</span></div>
                <div className="h-2.5 overflow-hidden rounded-full surface-2"><div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, background: c.accent }} /></div>
              </div>
            ))}
          </div>
        </section>
        <section className="card p-5">
          <h2 className="mb-4 font-extrabold">{t('topProducts')}</h2>
          {top.length === 0 ? <p className="text-sm text-2">—</p> : (
            <ol className="space-y-2.5">
              {top.map((p, i) => (
                <li key={p.name} className="flex items-center gap-3 text-sm">
                  <span className="grid size-7 place-items-center rounded-lg surface-2 text-xs font-black">{i + 1}</span>
                  <span className="flex-1 truncate font-semibold">{p.name}</span>
                  <span className="font-black" dir="ltr">×{p.qty}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between"><h2 className="font-extrabold">{t('dashTopDrivers')}</h2><Link to="/admin/drivers" className="text-sm font-bold text-brand">{t('seeAll')}</Link></div>
          {drivers.length === 0 ? <p className="text-sm text-2">{t('dashNoDriverRatings')}</p> : (
            <ol className="space-y-2.5">
              {drivers.map((d, i) => (
                <li key={d.id} className="flex items-center gap-3 text-sm">
                  <span className={`grid size-7 place-items-center rounded-lg text-xs font-black ${i === 0 ? 'bg-amber-400 text-ink' : 'surface-2'}`}>{i + 1}</span>
                  <span className="flex-1 truncate font-semibold">{d.name}</span>
                  <span className="flex items-center gap-1 font-black" dir="ltr"><Star className="size-3.5 text-amber-500" fill="currentColor" strokeWidth={0} />{d.avg.toFixed(1)} <span className="text-[11px] font-semibold text-2">({d.count})</span></span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="font-extrabold">{t('recentOrders')}</h2><Link to="/admin/orders" className="text-sm font-bold text-brand">{t('seeAll')}</Link></div>
        <OrdersTable orders={orders!.slice(0, 8)} />
      </section>
    </div>
  )
}

export function OrdersTable({ orders }: { orders: Order[] }) {
  const { t, lang } = usePrefs()
  if (orders.length === 0) return <p className="card p-6 text-center text-sm text-2">{t('noOrders')}</p>
  return (
    <div className="card divide-y divide-[var(--border)] overflow-hidden">
      {orders.map(o => (
        <Link key={o.id} to={`/orders/${o.id}`} className="flex items-center gap-3 p-4 transition hover:bg-[var(--surface-2)]">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl surface-2 text-xs font-black" dir="ltr">#{o.order_no}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold">{o.profiles?.full_name || o.profiles?.shop_name || '—'}{o.profiles?.city && <span className="font-semibold text-2"> · {placeLabel(o.profiles.city, lang)}</span>}</p>
            <p className="truncate text-xs text-2">{dateTime(o.created_at, lang)} · {o.items_count} {t('items')}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <span className="text-sm font-extrabold" dir="ltr">{money(o.total, lang)}</span>
            <StatusBadge status={o.status} />
          </div>
        </Link>
      ))}
    </div>
  )
}
