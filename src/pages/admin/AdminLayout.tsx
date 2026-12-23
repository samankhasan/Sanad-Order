import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Boxes, Settings2, ShoppingBag, Users } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { usePrefs } from '../../context/PrefsContext'
import { cn } from '../../lib/format'
import { useAuth } from '../../context/AuthContext'

interface Tab { to: string; label: string; end?: boolean; badge?: number }

const LAST_KEY = 'sanad.admin.lastTab'
const readLast = (): Record<string, string> => { try { return JSON.parse(sessionStorage.getItem(LAST_KEY) || '{}') } catch { return {} } }

/** Admin area: the many admin pages are split into 4 sections (a sliding segmented control),
 *  and only the pages of the chosen section are shown underneath, so the menu stays short on a phone. */
export default function AdminLayout() {
  const { t } = usePrefs()
  const location = useLocation()
  const navigate = useNavigate()
  const { isAdmin } = useAuth()
  // open (unfixed) app errors → red dot on the System section and the Errors tab
  const [openErrors, setOpenErrors] = useState(0)
  useEffect(() => {
    if (!isAdmin) return
    supabase.from('app_errors').select('id', { count: 'exact', head: true }).is('resolved_at', null).then(({ count }) => setOpenErrors(count ?? 0))
  }, [isAdmin, location.pathname])
  // pending shop-owner requests → badge on People and the Shop owners tab
  const [wsPending, setWsPending] = useState(0)
  useEffect(() => {
    if (!isAdmin) return
    supabase.from('wholesale_requests').select('id', { count: 'exact', head: true }).eq('status', 'pending').then(({ count }) => setWsPending(count ?? 0))
  }, [isAdmin, location.pathname])

  const groups: { key: string; label: string; icon: typeof ShoppingBag; tabs: Tab[] }[] = [
    { key: 'sales', label: t('grpSales'), icon: ShoppingBag, tabs: [
      { to: '/admin', label: t('dashboard'), end: true },
      { to: '/admin/orders', label: t('manageOrders') },
      { to: '/admin/reports', label: t('navReports') },
      { to: '/admin/payments', label: t('paymentSettings') },
      { to: '/admin/delivery-fees', label: t('navDeliveryFees') }
    ] },
    { key: 'catalog', label: t('grpCatalog'), icon: Boxes, tabs: [
      { to: '/admin/products', label: t('manageProducts') },
      { to: '/admin/categories', label: t('categories') },
      { to: '/admin/banners', label: t('ads') }
    ] },
    { key: 'people', label: t('grpPeople'), icon: Users, tabs: [
      { to: '/admin/customers', label: t('customers') },
      { to: '/admin/wholesale', label: t('wsShops'), badge: wsPending },
      { to: '/admin/referrals', label: t('inviteFriends') },
      { to: '/admin/drivers', label: t('navDrivers') },
      { to: '/admin/support', label: t('messages') },
      { to: '/admin/challenges', label: t('challenges') },
      { to: '/admin/notify', label: t('notifications') }
    ] },
    { key: 'system', label: t('grpSystem'), icon: Settings2, tabs: [
      { to: '/admin/activity', label: t('navActivity') },
      { to: '/admin/errors', label: t('navErrors'), badge: openErrors },
      { to: '/admin/backups', label: t('navBackups') }
    ] }
  ]

  const path = location.pathname.replace(/\/+$/, '') || '/admin'
  const owns = (tab: Tab) => tab.end ? path === tab.to : path === tab.to || path.startsWith(tab.to + '/')
  const activeIdx = Math.max(0, groups.findIndex(g => g.tabs.some(owns)))
  const active = groups[activeIdx]

  // remember the last page opened in each section, so switching back lands where you were
  useEffect(() => {
    const tab = active.tabs.find(owns)
    if (tab) try { sessionStorage.setItem(LAST_KEY, JSON.stringify({ ...readLast(), [active.key]: tab.to })) } catch { /* private mode */ }
  }, [path]) // eslint-disable-line react-hooks/exhaustive-deps

  function openGroup(i: number) {
    const g = groups[i]
    const last = readLast()[g.key]
    navigate(g.tabs.some(x => x.to === last) ? last : g.tabs[0].to, { replace: true })
  }

  // operators: receive orders, answer messages, add products and members (only 4 pages, no sections needed)
  const OPERATOR = ['/admin/orders', '/admin/support', '/admin/products', '/admin/customers']
  const allTabs = groups.flatMap(g => g.tabs)
  const subTabs = isAdmin ? active.tabs : OPERATOR.map(to => allTabs.find(x => x.to === to)!).filter(Boolean)

  return (
    <div>
      <div className="app-bar !border-theme border-b" data-scrolled="true"><div className="page px-g pb-3">
        <div className="flex min-h-[56px] items-center gap-2">
          <h1 className="text-xl font-extrabold">{isAdmin ? t('admin') : t('role_operator')}</h1>
          <span className="h-1.5 w-10 rounded-full sanad-stripe" />
        </div>

        {isAdmin && (
          <div role="tablist" data-tour="admin-groups" aria-label={t('admin')} className="relative mb-2.5 grid grid-cols-4 rounded-2xl surface-2 p-1">
            {/* sliding highlight */}
            <span aria-hidden className="absolute inset-y-1 rounded-xl bg-[var(--surface)] shadow-sm ring-1 ring-black/5 transition-[inset-inline-start] duration-300 ease-out dark:ring-white/10"
              style={{ width: 'calc((100% - 0.5rem) / 4)', insetInlineStart: `calc(0.25rem + ${activeIdx} * (100% - 0.5rem) / 4)` }} />
            {groups.map((g, i) => {
              const Icon = g.icon
              const on = i === activeIdx
              const dot = (g.key === 'system' && openErrors > 0) || (g.key === 'people' && wsPending > 0)
              return (
                <button key={g.key} role="tab" aria-selected={on} onClick={() => openGroup(i)}
                  className={cn('relative z-10 flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[12px] font-extrabold transition-colors sm:flex-row sm:gap-2 sm:text-sm', on ? 'text-[var(--primary)]' : 'text-2')}>
                  <span className="relative">
                    <Icon className="size-5" />
                    {dot && <span className="absolute -end-1 -top-1 size-2.5 rounded-full bg-s-red ring-2 ring-[var(--surface-2)]" />}
                  </span>
                  <span className="max-w-full truncate">{g.label}</span>
                </button>
              )
            })}
          </div>
        )}

        <nav key={isAdmin ? active.key : 'op'} data-tour="admin-tabs" className="no-scrollbar fade-in -mx-[var(--gutter)] flex gap-2 overflow-x-auto px-[var(--gutter)] md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
          {subTabs.map(tab => (
            <NavLink key={tab.to} to={tab.to} end={tab.end}
              replace className={({ isActive }) => cn('filter-chip shrink-0', isActive && '!border-transparent !bg-[var(--primary)] !text-[var(--on-primary)]')}>
              {tab.label}
              {!!tab.badge && <span className="grid h-5 min-w-5 place-items-center rounded-full bg-s-red px-1 text-[10px] font-black text-white">{tab.badge}</span>}
            </NavLink>
          ))}
        </nav>
      </div></div>
      <div className="page px-g pt-4"><Outlet /></div>
    </div>
  )
}
