import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Capacitor } from '@capacitor/core'
import { Browser } from '@capacitor/browser'
import { ArrowLeft, ArrowRight, Bell, BellRing, ChevronLeft, ChevronRight, CircleHelp, Flame, MessageCircle, Star, PackageSearch, ReceiptText, RotateCcw, Search, Sparkles, Truck, X } from 'lucide-react'
import { usePrefs } from '../context/PrefsContext'
import { useAuth } from '../context/AuthContext'
import { useNotifications } from '../context/NotificationsContext'
import { useBanners, useCategories, usePopularProducts, useProducts } from '../lib/data'
import { supabase } from '../lib/supabase'
import { BrandLogo, EmptyState, ErrorBox, PullToRefresh, Skeleton, Spinner, StatusBadge } from '../components/ui'
import ProductCard from '../components/ProductCard'
import CreditFooter from '../components/CreditFooter'
import ProductSheet from '../components/ProductSheet'
import { assetUrl, cn, money } from '../lib/format'
import type { HomeBanner, Order, OrderStatus, Product } from '../lib/types'
import { enablePush, isNative, pushState } from '../lib/push'

function SectionTitle({ title, to, icon }: { title: string; to?: string; icon?: React.ReactNode }) {
  const { t } = usePrefs()
  return (
    <div className="mb-3 flex min-h-12 items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-lg font-extrabold">{icon}{title}</h2>
      {to && <Link to={to} className="flex min-h-12 items-center px-2 text-sm font-bold text-brand">{t('seeAll')}</Link>}
    </div>
  )
}

const TRACK_STEPS: OrderStatus[] = ['confirmed', 'preparing', 'on_the_way', 'delivered']
const STEP_OF: Record<OrderStatus, number> = { pending: 0, confirmed: 1, preparing: 2, ready: 2, on_the_way: 3, delivered: 4, cancelled: 0 }

type StripTab = { key: string; label: string; icon: React.ReactNode; items: Product[]; ranked?: boolean; empty?: string }

/** One horizontal row of products; the title row switches between lists (newest / most popular). */
function ProductStrip({ tabs, accentOf, onOpen }: { tabs: StripTab[]; accentOf: (id: string) => string | undefined; onOpen: (p: Product) => void }) {
  // always opens on the first tab (newest); the member can switch to the others
  const [active, setActive] = useState(tabs[0]?.key)
  const tab = tabs.find(x => x.key === active) ?? tabs[0]
  if (!tab) return null
  return (
    <section>
      <div className="no-scrollbar mb-3 flex min-h-12 items-center gap-2 overflow-x-auto">
        {tabs.map(x => (
          <button key={x.key} onClick={() => setActive(x.key)} aria-pressed={x.key === tab.key}
            className={cn('flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-extrabold transition',
              x.key === tab.key ? 'bg-[var(--primary)] text-[var(--on-primary)] shadow' : 'surface-2 text-2')}>
            {x.icon}{x.label}
          </button>
        ))}
      </div>
      {tab.items.length === 0 && tab.empty && <p className="card p-6 text-center text-sm font-semibold text-2">{tab.empty}</p>}
      <div key={tab.key} className="grid-products">
        {tab.items.slice(0, 6).map((p, i) => (
          <ProductCard key={p.id} index={i} product={p} accent={accentOf(p.category_id)} onOpen={() => onOpen(p)} rank={tab.ranked ? i + 1 : undefined} />
        ))}
      </div>
    </section>
  )
}

/** Ad banners set by the admin (Admin → Ads). Swipeable; advances on its own every few seconds. */
function Banners({ items }: { items: HomeBanner[] }) {
  const navigate = useNavigate()
  const ref = useRef<HTMLDivElement>(null)
  const [cur, setCur] = useState(0)
  const many = items.length > 1
  useEffect(() => {
    if (!many) return
    const id = setInterval(() => {
      const el = ref.current; if (!el) return
      const next = (cur + 1) % items.length
      const child = el.children[next] as HTMLElement | undefined
      const r = el.getBoundingClientRect()
      // only while the banners are fully on screen, so the page never jumps
      if (child && r.top >= 0 && r.bottom <= innerHeight) child.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })
    }, 5000)
    return () => clearInterval(id)
  }, [cur, many, items.length])
  function onScroll() {
    const el = ref.current; if (!el) return
    const w = (el.children[0] as HTMLElement | undefined)?.offsetWidth || 1
    setCur(Math.min(items.length - 1, Math.round(Math.abs(el.scrollLeft) / w)))
  }
  function open(link: string | null) {
    if (!link) return
    if (/^https?:\/\//i.test(link)) {
      if (Capacitor.isNativePlatform()) Browser.open({ url: link })
      else window.open(link, '_blank', 'noopener')
    } else navigate(link.replace(/^#/, ''))
  }
  return (
    <section>
      <div ref={ref} onScroll={onScroll} className="no-scrollbar -mx-[var(--gutter)] flex snap-x snap-mandatory gap-3 overflow-x-auto px-[var(--gutter)] sm:justify-center">
        {items.map(b => (
          <button key={b.slot} onClick={() => open(b.link)} disabled={!b.link}
            className={cn('rise relative aspect-[2/1] shrink-0 snap-center overflow-hidden rounded-[24px] bg-[var(--surface-2)] shadow-sm transition active:scale-[.98] disabled:active:scale-100', many ? 'w-[88%] sm:w-[calc(50%-6px)] sm:max-w-[520px]' : 'w-full sm:max-w-[620px]')}>
            <img src={b.image_url!} alt="" className="size-full object-cover" loading="lazy" />
          </button>
        ))}
      </div>
      {many && (
        <div className="mt-2 flex justify-center gap-1.5 sm:hidden">
          {items.map((b, i) => <span key={b.slot} className={cn('h-1.5 rounded-full transition-all', i === cur ? 'w-5 bg-[var(--primary)]' : 'w-1.5 bg-[var(--surface-3)]')} />)}
        </div>
      )}
    </section>
  )
}

export default function Home() {
  const { t, catName, dir, lang } = usePrefs()
  const { profile, session } = useAuth()
  const { unread } = useNotifications()
  const { categories, error, reload } = useCategories()
  const { products, reload: reloadProducts } = useProducts()
  const { popular, reload: reloadPopular } = usePopularProducts(10)
  const { banners, reload: reloadBanners } = useBanners()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<Product | null>(null)
  const [recent, setRecent] = useState<Order[] | null>(null)
  const Chevron = dir === 'rtl' ? ChevronLeft : ChevronRight

  const loadRecent = useCallback(async () => {
    if (!session) return
    const { data } = await supabase.from('orders').select('*').eq('user_id', session.user.id).order('created_at', { ascending: false }).limit(3)
    setRecent((data as Order[]) ?? [])
  }, [session])
  useEffect(() => { loadRecent() }, [loadRecent])

  // a product from a recently delivered order that the member has not rated yet → invite them to rate it
  const [toRate, setToRate] = useState<string | null>(null)
  const [rateFocus, setRateFocus] = useState(false)
  useEffect(() => {
    const o = recent?.find(x => x.status === 'delivered' && Date.now() - new Date(x.updated_at).getTime() < 14 * 864e5)
    if (!o || !session) { setToRate(null); return }
    let live = true
    ;(async () => {
      const { data: items } = await supabase.from('order_items').select('product_id').eq('order_id', o.id)
      const ids = [...new Set(((items as { product_id: string | null }[]) ?? []).map(i => i.product_id).filter(Boolean))] as string[]
      if (!ids.length) { if (live) setToRate(null); return }
      const { data: done } = await supabase.from('product_reviews').select('product_id').eq('user_id', session.user.id).in('product_id', ids)
      const rated = new Set(((done as { product_id: string }[]) ?? []).map(r => r.product_id))
      if (live) setToRate(ids.find(id => !rated.has(id)) ?? null)
    })()
    return () => { live = false }
  }, [recent, session])
  // website: invite the member to turn on notifications (rewards, order updates); "Later" hides it for a week
  const [askPush, setAskPush] = useState(() => {
    if (isNative || pushState() !== 'default') return false
    try { return Date.now() - Number(localStorage.getItem('so.pushAskLater') || 0) > 7 * 864e5 } catch { return true }
  })
  const [pushBusy, setPushBusy] = useState(false)
  const nav = useNavigate()
  async function turnOnPush() {
    setPushBusy(true)
    try { await enablePush(p => nav(p)) } catch { /* the Notifications page shows details */ }
    setPushBusy(false); setAskPush(false)
  }
  function pushLater() { try { localStorage.setItem('so.pushAskLater', String(Date.now())) } catch { /* ignore */ } setAskPush(false) }

  const rateProduct = useMemo(() => products?.find(p => p.id === toRate) ?? null, [products, toRate])
  // a recently delivered order (brought by a driver) whose delivery the member has not rated yet
  const [rateOrder, setRateOrder] = useState<Order | null>(null)
  useEffect(() => {
    const o = recent?.find(x => x.status === 'delivered' && x.driver_id && Date.now() - new Date(x.updated_at).getTime() < 14 * 864e5)
    if (!o) { setRateOrder(null); return }
    let live = true
    supabase.from('delivery_ratings').select('order_id').eq('order_id', o.id).maybeSingle()
      .then(({ data }) => { if (live) setRateOrder(data ? null : o) })
    return () => { live = false }
  }, [recent])
  const refresh = useCallback(() => Promise.all([reload(), reloadProducts(), reloadPopular(), reloadBanners(), loadRecent()]), [reload, reloadProducts, reloadPopular, reloadBanners, loadRecent])

  const counts = useMemo(() => {
    const m: Record<string, number> = {}
    products?.forEach(p => { m[p.category_id] = (m[p.category_id] || 0) + 1 })
    return m
  }, [products])
  const newest = useMemo(() => [...(products ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 10), [products])
  const activeOrders = recent?.filter(o => !['delivered', 'cancelled'].includes(o.status)).length ?? 0
  const activeOrder = recent?.find(o => !['delivered', 'cancelled'].includes(o.status)) ?? null
  const trackStep = activeOrder ? STEP_OF[activeOrder.status] : 0
  const heroImg = (popular?.[0] ?? newest[0])?.image_url ?? null
  const productsRef = useRef<HTMLDivElement>(null)
  const Arrow = dir === 'rtl' ? ArrowLeft : ArrowRight

  const results = useMemo(() => {
    const s = q.trim().toLowerCase()
    if (!s || !products) return null
    return products.filter(p => [p.name, p.sku, p.size, p.description].some(v => v?.toLowerCase().includes(s)))
  }, [q, products])

  const accentOf = (id: string) => categories?.find(c => c.id === id)?.accent
  const hour = new Date().getHours()
  const name = profile?.full_name?.split(' ')[0]

  return (
    <PullToRefresh onRefresh={refresh}>
      {/* ===== Top bar + search ===== */}
      <section className="page px-g pt-[calc(var(--sat)+8px)]">
        <div className="flex min-h-[64px] items-center gap-3">
          <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white p-1.5 shadow-sm ring-1 ring-black/5">
            <img src={assetUrl('brands/sanad-mark.png')} alt="Sanad" className="size-full object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-2">{hour < 12 ? t('goodMorning') : t('goodEvening')} 👋</p>
            <p className="truncate text-lg font-black leading-tight">{name || t('welcome')}</p>
          </div>
          <Link to="/notifications" data-tour="bell" aria-label={t('notifications')} className="icon-btn card relative">
            <Bell className="size-[22px]" />
            {unread > 0 && <span key={unread} className="bump absolute end-1.5 top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-s-red px-1 text-[10px] font-black text-white ring-2 ring-[var(--surface)]">{unread > 9 ? '9+' : unread}</span>}
          </Link>
        </div>

        <div className="relative mt-3" data-tour="search">
          <Search className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-gray-400" />
          <input
            type="search" enterKeyHint="search"
            value={q} onChange={e => setQ(e.target.value)}
            placeholder={t('searchPlaceholder')}
            className="h-14 w-full rounded-2xl border-0 bg-[var(--surface)] ps-12 pe-12 text-[var(--text)] shadow-[0_6px_18px_rgba(11,18,32,.06)] outline-none ring-1 ring-[var(--border)] placeholder:text-gray-400 focus:ring-2 focus:ring-[#0284d6]/40 [&::-webkit-search-cancel-button]:hidden"
          />
          {q && <button aria-label="clear" onClick={() => setQ('')} className="absolute end-1 top-1/2 grid size-12 -translate-y-1/2 place-items-center text-gray-500"><X className="size-5" /></button>}
        </div>
      </section>

      <div className="page px-g relative mt-5 space-y-7">
        {error && <ErrorBox message={error} onRetry={reload} />}

        {results ? (
          <section className="card p-3 sm:p-4">
            <p className="mb-3 px-1 text-sm font-bold text-2">{results.length} {t('products')}</p>
            {results.length === 0
              ? <EmptyState icon={<PackageSearch className="size-9" />} title={t('noResults')} />
              : <div className="grid-products">
                  {results.map((p, i) => <ProductCard key={p.id} index={i} product={p} accent={accentOf(p.category_id)} onOpen={() => setOpen(p)} />)}
                </div>}
          </section>
        ) : (
          <>
            {/* ===== Rate a delivered order ===== */}
            {rateProduct && (
              <button type="button" onClick={() => { setRateFocus(true); setOpen(rateProduct) }} className="rise card flex w-full items-center gap-3 p-3 text-start ring-2 ring-amber-400/40 transition active:scale-[.99]">
                <span className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl bg-white">
                  {rateProduct.image_url ? <img src={rateProduct.image_url} alt="" className="size-full object-contain p-1" /> : <Star className="size-6 text-amber-400" fill="currentColor" strokeWidth={0} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-bold text-2">{t('rateDeliveredTitle')}</p>
                  <p className="truncate font-extrabold">{rateProduct.name}</p>
                  <p className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400"><span dir="ltr" className="shrink-0">★★★★★</span><span className="truncate">{t('howWasProduct')}</span></p>
                </div>
                <Chevron className="size-5 shrink-0 text-2" />
              </button>
            )}

            {/* ===== Rate the delivery ===== */}
            {!rateProduct && rateOrder && (
              <Link to={`/orders/${rateOrder.id}`} className="rise card flex w-full items-center gap-3 p-3 ring-2 ring-sky-400/40 transition active:scale-[.99]">
                <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-sky-50 text-[#0284d6] dark:bg-sky-500/15"><Truck className="size-7" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-extrabold">{t('rateDelivery')}</p>
                  <p className="truncate text-xs text-2">{t('orderLabel')} <span dir="ltr">#{rateOrder.order_no}</span> · <span className="font-bold text-amber-600 dark:text-amber-400" dir="ltr">★★★★★</span></p>
                </div>
                <Chevron className="size-5 shrink-0 text-2" />
              </Link>
            )}

            {/* ===== Turn on notifications (website) ===== */}
            {askPush && (
              <section className="rise flex items-center gap-3 rounded-[22px] bg-ink p-4 text-white shadow-lg dark:bg-[var(--surface-2)]">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/10"><BellRing className="size-6" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold">{t('pushAskTitle')}</p>
                  <p className="text-xs leading-5 text-white/70">{t('pushAskHint')}</p>
                  <div className="mt-2 flex gap-2">
                    <button onClick={turnOnPush} disabled={pushBusy} className="btn min-h-10 bg-white px-4 py-1.5 text-sm text-ink">{pushBusy ? <Spinner className="size-4" /> : <Bell className="size-4" />}{t('turnOn')}</button>
                    <button onClick={pushLater} className="btn min-h-10 px-3 py-1.5 text-sm text-white/80">{t('later')}</button>
                  </div>
                </div>
              </section>
            )}

            {/* ===== Hero card ===== */}
            <section className="rise relative min-h-[204px] overflow-hidden rounded-[28px] bg-ink p-5 text-white shadow-lg dark:ring-1 dark:ring-white/10">
              <div className="pointer-events-none absolute -end-24 -top-10 size-64 rotate-45 rounded-[60px] opacity-50 blur-2xl sanad-stripe" />
              {heroImg && <img src={heroImg} alt="" className="pointer-events-none absolute bottom-3 end-2 h-[150px] w-[40%] object-contain drop-shadow-[0_18px_20px_rgba(0,0,0,.45)] sm:h-[170px]" />}
              <div className="relative max-w-[60%]">
                <p className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white/90">
                  <span className="size-1.5 shrink-0 rounded-full bg-s-yellow" /><span className="truncate">{t('officialDistributor')}</span>
                </p>
                <h1 className="mt-3 text-[18px] font-black leading-[1.55] xs:text-[20px]">{t('heroTitle')}</h1>
                <button type="button" onClick={() => productsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
                  className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-white px-4 text-sm font-black text-ink shadow transition active:scale-95">
                  {t('shopNow')}<Arrow className="size-4" />
                </button>
              </div>
              <div className="absolute inset-x-0 bottom-0 h-1.5 sanad-stripe" />
            </section>

            {/* ===== Brands ===== */}
            <section>
              <SectionTitle title={t('brands')} />
              <div className="grid max-w-2xl grid-cols-4 gap-2.5 sm:gap-4" data-tour="brands">
                {!categories && [0, 1, 2, 3].map(i => <Skeleton key={i} className="aspect-square rounded-[22px]" />)}
                {categories?.map((c, i) => (
                  <Link key={c.id} to={`/c/${c.slug}`} className="rise group flex min-w-0 flex-col items-center gap-1 text-center" style={{ animationDelay: `${i * 60}ms` }}>
                    <span className="relative grid aspect-square w-full place-items-center rounded-[22px] bg-white p-3 shadow-sm ring-1 ring-black/5 transition group-active:scale-95">
                      <BrandLogo category={c} className="size-full !bg-transparent transition duration-500 group-hover:scale-105" />
                      <span className="absolute bottom-2 h-[3px] w-5 rounded-full" style={{ background: c.accent }} />
                    </span>
                    <span className="mt-1 w-full truncate text-xs font-extrabold">{catName(c)}</span>
                    <span className="w-full truncate text-[10.5px] font-semibold text-2">{counts[c.id] ?? 0} {t('products')}</span>
                  </Link>
                ))}
              </div>
            </section>

            {/* ===== Quick actions ===== */}
            <section className="grid grid-cols-3 gap-2 xs:gap-3" data-tour="quick">
              {[
                { to: '/orders', icon: ReceiptText, label: t('myOrders'), badge: activeOrders, color: '#0284d6' },
                { to: recent?.[0] ? `/orders/${recent[0].id}` : '/orders', icon: RotateCcw, label: t('quickReorder'), color: '#4fa62f' },
                { to: '/support', icon: CircleHelp, label: t('quickAsk'), color: '#f36f21' }
              ].map(a => (
                <Link key={a.label} to={a.to} className="rise card relative flex min-h-[92px] flex-col items-center justify-center gap-2 p-2 text-center active:scale-[.97] transition">
                  <span className="grid size-11 place-items-center rounded-2xl text-white shadow-md" style={{ background: a.color }}><a.icon className="size-5" /></span>
                  <span className="line-clamp-2 text-xs font-bold leading-tight">{a.label}</span>
                  {!!a.badge && <span className="absolute end-2 top-2 grid h-5 min-w-5 place-items-center rounded-full bg-s-red px-1 text-[10px] font-black text-white">{a.badge}</span>}
                </Link>
              ))}
            </section>

            {/* ===== Active order tracking ===== */}
            {activeOrder && (
              <Link to={`/orders/${activeOrder.id}`} className="rise card block p-4 transition active:scale-[.99]">
                <div className="flex items-center gap-3">
                  <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sky-50 text-[#0284d6] dark:bg-sky-500/15"><Truck className="size-6" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-extrabold">{t('orderLabel')} <span dir="ltr">#{activeOrder.order_no}</span></p>
                    <p className="truncate text-xs text-2">{activeOrder.items_count} {t('items')} · <span dir="ltr">{money(activeOrder.total, lang)}</span></p>
                  </div>
                  <StatusBadge status={activeOrder.status} />
                </div>
                <div className="mt-4 grid grid-cols-4 gap-1.5">
                  {TRACK_STEPS.map((s, i) => (
                    <div key={s} className="min-w-0">
                      <div className={cn('h-1.5 rounded-full transition-colors', i < trackStep ? 'bg-[#0284d6]' : 'bg-[var(--surface-3)]')} />
                      <p className={cn('mt-1.5 truncate text-center text-[10.5px] font-bold', i < trackStep ? 'text-[#0284d6] dark:text-sky-400' : 'text-2')}>{t(`status_${s}` as never)}</p>
                    </div>
                  ))}
                </div>
              </Link>
            )}

            {/* ===== Ads (admin-managed) ===== */}
            {banners && banners.length > 0 && <Banners items={banners} />}

            {/* ===== Newest / most popular (one row) ===== */}
            <div ref={productsRef} className="scroll-mt-4">
            <ProductStrip key={popular?.length ? "p" : "n"} accentOf={accentOf} onOpen={setOpen} tabs={[
              ...(popular && popular.length ? [{ key: 'popular', label: t('popularTab'), icon: <Flame className="size-4" />, items: popular, ranked: true }] : []),
              { key: 'new', label: t('newArrivals'), icon: <Sparkles className="size-4" />, items: newest }
            ]} />
            </div>

            {/* ===== Recent orders ===== */}
            {recent && recent.length > 0 && (
              <section>
                <SectionTitle title={t('recentOrders')} to="/orders" />
                <div className="card divide-y divide-[var(--border)] overflow-hidden">
                  {recent.map(o => (
                    <Link key={o.id} to={`/orders/${o.id}`} className="flex min-h-[72px] items-center gap-3 px-4 py-3 active:bg-[var(--surface-2)]">
                      <div className="grid size-12 shrink-0 place-items-center rounded-2xl surface-2 text-xs font-black" dir="ltr">#{o.order_no}</div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold" dir="ltr">{money(o.total, lang)}</p>
                        <p className="truncate text-xs text-2">{o.items_count} {t('items')}</p>
                      </div>
                      <StatusBadge status={o.status} />
                    </Link>
                  ))}
                </div>
              </section>
            )}

            {/* ===== Ask an expert ===== */}
            <Link to="/support" className="flex min-h-[76px] items-center gap-3 rounded-[24px] bg-gradient-to-br from-[#0b3c7d] to-[#0284d6] p-4 text-white shadow-lg transition active:scale-[.99]">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/15"><MessageCircle className="size-6" /></span>
              <div className="min-w-0 flex-1">
                <p className="font-extrabold">{t('expertCardTitle')}</p>
                <p className="line-clamp-2 text-xs text-white/80">{t('expertCardHint')}</p>
              </div>
              <span className="shrink-0 rounded-xl bg-white px-3 py-2 text-xs font-black text-[#0b3c7d]">{t('askNow')}</span>
            </Link>

            <footer className="flex flex-col items-center gap-1.5 pt-2 text-center text-xs font-semibold text-2">
              <div className="mb-1 h-1 w-16 rounded-full sanad-stripe" />
              <CreditFooter />
            </footer>
          </>
        )}
      </div>
      <ProductSheet product={open} accent={open ? accentOf(open.category_id) : undefined} focusRating={rateFocus} onClose={() => { setOpen(null); setRateFocus(false); if (rateFocus) { loadRecent(); reloadProducts() } }} />
    </PullToRefresh>
  )
}
