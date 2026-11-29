import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { usePrefs } from '../context/PrefsContext'
import { useAuth } from '../context/AuthContext'
import { TOUR_START, TOUR_UI, tourSteps, type TourRole } from '../lib/tourText'
import { cn } from '../lib/format'

const Ctx = createContext<{ start: () => void } | null>(null)
export const useTour = () => useContext(Ctx)!

const VERSION = 'v1'
const storeKey = (role: TourRole, uid: string) => `sanad.tour.${VERSION}.${role}.${uid}`
const seen = (k: string) => { try { return localStorage.getItem(k) === '1' } catch { return true } }
const markSeen = (k: string) => { try { localStorage.setItem(k, '1') } catch { /* ignore */ } }

/** the visible element for a step (the nav exists twice: bottom bar on phones, rail on wide screens) */
function findTarget(name?: string): HTMLElement | null {
  if (!name) return null
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  return null
}

/** First-run guided tour for each role (customer, driver, operator, admin), in the app language.
 *  Shown once per account and device; "App guide" in the account menu plays it again. */
export function TourProvider({ children }: { children: ReactNode }) {
  const { session, profile, isAdmin, isOperator, isDriver } = useAuth()
  const { pathname } = useLocation()
  const nav = useNavigate()
  const [running, setRunning] = useState(false)
  const role: TourRole = isAdmin ? 'admin' : isOperator ? 'operator' : isDriver ? 'driver' : 'customer'
  const uid = session?.user.id
  const key = uid ? storeKey(role, uid) : ''

  // first time on the role's home screen → start after the page has settled
  useEffect(() => {
    if (!uid || !profile || running || seen(key) || pathname !== TOUR_START[role]) return
    const tm = setTimeout(() => setRunning(true), 1200)
    return () => clearTimeout(tm)
  }, [uid, profile, key, role, pathname, running])

  const start = useCallback(() => {
    if (pathname !== TOUR_START[role]) nav(TOUR_START[role])
    setTimeout(() => setRunning(true), 600)
  }, [pathname, role, nav])

  const finish = useCallback(() => { markSeen(key); setRunning(false) }, [key])

  return (
    <Ctx.Provider value={useMemo(() => ({ start }), [start])}>
      {children}
      {running && <TourOverlay role={role} onClose={finish} />}
    </Ctx.Provider>
  )
}

function TourOverlay({ role, onClose }: { role: TourRole; onClose: () => void }) {
  const { lang, dir } = usePrefs()
  const steps = useMemo(() => tourSteps(role, lang), [role, lang])
  const ui = TOUR_UI[lang]
  const rtl = dir === 'rtl'
  const [i, setI] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const step = steps[i]

  // find the step's element, bring it into view, and keep the spotlight on it
  useLayoutEffect(() => {
    let el = findTarget(step.target)
    if (!el && step.target) { // element not on this screen (e.g. no alerts card) → skip the step
      const next = steps.findIndex((s, k) => k > i && (!s.target || findTarget(s.target)))
      if (next > i) { setI(next); return }
    }
    const measure = () => { el = findTarget(step.target); setRect(el ? el.getBoundingClientRect() : null) }
    if (el && getComputedStyle(el).position !== 'fixed' && !el.closest('.nav-bar,.nav-rail')) el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    measure()
    const tm = setTimeout(measure, 450)
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => { clearTimeout(tm); window.removeEventListener('resize', measure); window.removeEventListener('scroll', measure, true) }
  }, [i, step.target, steps])

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') setI(x => rtl ? Math.max(0, x - 1) : Math.min(steps.length - 1, x + 1)); if (e.key === 'ArrowLeft') setI(x => rtl ? Math.min(steps.length - 1, x + 1) : Math.max(0, x - 1)) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose, rtl, steps.length])

  const last = i === steps.length - 1
  const pad = 8
  const hole = rect && { top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }
  const below = hole ? hole.top + hole.height / 2 < window.innerHeight / 2 : false
  const cardPos: CSSProperties = hole
    ? (below ? { top: Math.min(hole.top + hole.height + 14, window.innerHeight - 260) } : { bottom: Math.min(window.innerHeight - hole.top + 14, window.innerHeight - 260) })
    : { top: '50%', transform: 'translateY(-50%)' }
  const Next = rtl ? ChevronLeft : ChevronRight
  const Prev = rtl ? ChevronRight : ChevronLeft

  return (
    <div className="fixed inset-0 z-[200]" role="dialog" aria-modal="true" aria-label={step.title}>
      {/* dim + spotlight (the hole lets the highlighted part show through) */}
      {hole
        ? <div className="pointer-events-none fixed rounded-[20px] ring-4 ring-white/80 transition-all duration-300 ease-out" style={{ ...hole, boxShadow: '0 0 0 9999px rgb(2 6 23 / .66)' }} />
        : <div className="fixed inset-0 bg-slate-950/70 fade-in" />}
      {/* clicks outside the card do nothing (the page underneath stays still) */}
      <div className="fixed inset-0" onClick={e => e.stopPropagation()} />

      <div key={i} className="pop-in fixed inset-x-4 mx-auto max-w-sm rounded-3xl bg-[var(--surface)] p-5 text-[var(--text)] shadow-2xl" style={cardPos}>
        <button onClick={onClose} aria-label={ui.skip} className="absolute end-3 top-3 grid size-9 place-items-center rounded-full text-2 active:bg-[var(--surface-2)]"><X className="size-4" /></button>
        <div className="flex items-start gap-3 pe-8">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-[var(--surface-2)] text-2xl">{step.emoji}</span>
          <div className="min-w-0">
            <p className="text-lg font-black leading-tight">{step.title}</p>
            <p className="mt-1.5 whitespace-pre-line text-sm leading-6 text-2">{step.body}</p>
          </div>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <div className="flex flex-1 items-center gap-1" aria-hidden>
            {steps.map((_, k) => <span key={k} className={cn('h-1.5 rounded-full transition-all', k === i ? 'w-5 bg-[var(--primary)]' : 'w-1.5 bg-[var(--border)]')} />)}
          </div>
          {i > 0
            ? <button onClick={() => setI(i - 1)} className="btn btn-ghost min-h-11 px-3 text-sm"><Prev className="size-4" />{ui.back}</button>
            : <button onClick={onClose} className="btn btn-ghost min-h-11 px-3 text-sm text-2">{ui.skip}</button>}
          <button onClick={() => last ? onClose() : setI(i + 1)} className="btn btn-primary min-h-11 px-4 text-sm">{last ? ui.done : <>{ui.next}<Next className="size-4" /></>}</button>
        </div>
      </div>
    </div>
  )
}
