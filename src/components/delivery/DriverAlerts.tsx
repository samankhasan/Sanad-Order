import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BellRing, BellOff, Check, Package, Smartphone, Volume2, VolumeX } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { enablePush, isNative, pushStateAsync, type PushState } from '../../lib/push'
import { onSoundState, playSound, soundReady, unlockSound } from '../../lib/alertSound'
import { cn } from '../../lib/format'
import { reportError } from '../../lib/errors'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'

const SEEN_KEY = 'sanad.driver.seenOrders'
const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const standalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

/** Driver alerts:
 *  • a setup card until sound and notifications both work (iPhone web needs "Add to Home Screen" for alerts while closed)
 *  • a ringing banner + repeated "toot-toot" whenever a new order appears, until the driver taps "Seen" */
export default function DriverAlerts({ waiting, online, onOpen, onNew }: { waiting: { id: string; order_no: number }[] | null; online: boolean; onOpen: () => void; onNew: () => void }) {
  const { t } = usePrefs()
  const nav = useNavigate()
  const toast = useToast()
  const [, rerender] = useState(0)
  const [push, setPush] = useState<PushState>('default')
  // ringing order numbers; they count as seen only when the driver taps "Seen" (so a reload rings again)
  const [ring, setRing] = useState<number[] | null>(null)
  const { session } = useAuth()
  const uid = session?.user.id
  // orders this phone already showed the driver (kept across app restarts, so an order that came while the
  // app was closed still rings when it is opened)
  const seen = useRef<Set<string>>(new Set((() => { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '[]') as string[] } catch { return [] } })()))
  const remember = () => { try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen.current].slice(-200))) } catch { /* ignore */ } }

  useEffect(() => onSoundState(() => rerender(x => x + 1)), [])
  useEffect(() => { pushStateAsync().then(setPush).catch(() => {}) }, [])

  const addRing = (nos: number[]) => setRing(r => [...new Set([...(r ?? []), ...nos])])

  // waiting orders this phone has not shown yet → ring
  useEffect(() => {
    if (!waiting || !online) return
    const fresh = waiting.filter(o => !seen.current.has(o.id) && !seen.current.has(`#${o.order_no}`))
    if (fresh.length) addRing(fresh.map(o => o.order_no))
  }, [waiting, online]) // eslint-disable-line react-hooks/exhaustive-deps

  // second, independent signal: the "order to deliver" notification itself (rings even if the list is late)
  useEffect(() => {
    if (!uid) return
    const ch = supabase.channel('driver-alerts')
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `target_user=eq.${uid}` }, p => {
        const n = p.new as { link: string | null; title: string }
        if (n.link !== '/delivery') return
        const no = Number(/#(\d+)/.exec(n.title)?.[1])
        if (no) addRing([no])
        onNew()
      }).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [uid]) // eslint-disable-line react-hooks/exhaustive-deps

  // ring every 6 s for up to a minute, with vibration, until "Seen"
  useEffect(() => {
    if (!ring) return
    let n = 0
    const go = () => { playSound('delivery'); try { navigator.vibrate?.([500, 200, 500, 200, 500]) } catch { /* ignore */ } }
    go()
    const iv = setInterval(() => { if (++n >= 10) { clearInterval(iv); return } go() }, 6000)
    return () => clearInterval(iv)
  }, [ring])

  async function turnOnSound() {
    await unlockSound()
    playSound('delivery')
    rerender(x => x + 1)
  }
  // iPhone only shows the permission question when it is asked directly from the tap, so ask first
  // (anything awaited before it makes iOS refuse silently), then wake the sound.
  async function turnOnPush() {
    const asking = enablePush(p => nav(p))
    unlockSound()
    try {
      const st = await asking
      setPush(st)
      if (st === 'granted') toast(t('alPushOk'))
      else if (st === 'denied') toast(t('alPushDenied'), 'error')
      else reportError(new Error(`push not enabled: ${st}`), `ua: ${navigator.userAgent} standalone: ${standalone}`)
    } catch (e) {
      toast((e as Error).message, 'error')
      reportError(e, `driver push setup · ua: ${navigator.userAgent} standalone: ${standalone}`)
    }
  }

  const soundOk = soundReady()
  const iosWeb = isIos && !isNative && !standalone
  const pushOk = push === 'granted'
  const needsSetup = !soundOk || (!pushOk && push !== 'unsupported') || iosWeb

  return (
    <>
      {needsSetup && (
        <section data-tour="alerts" className="rounded-3xl border-2 border-amber-300 bg-amber-50 p-4 text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100">
          <p className="flex items-center gap-2 font-extrabold"><BellRing className="size-5" />{t('alSetupTitle')}</p>
          <div className="mt-3 grid gap-2">
            <button onClick={turnOnSound} className={cn('btn min-h-12 w-full justify-start px-4 text-sm', soundOk ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-white')}>
              {soundOk ? <Check className="size-5" /> : <VolumeX className="size-5" />}
              <span className="flex-1 text-start">{soundOk ? t('alSoundOk') : t('alSoundOn')}</span>
              {soundOk && <span className="flex items-center gap-1 text-xs opacity-90"><Volume2 className="size-4" />{t('alTest')}</span>}
            </button>
            {iosWeb ? (
              <div className="rounded-2xl bg-white/70 p-3 text-xs font-semibold leading-6 dark:bg-white/5">
                <p className="flex items-start gap-2"><Smartphone className="mt-1 size-4 shrink-0" />{t('alIosHint')}</p>
                <Link to="/account/install" className="mt-2 inline-flex font-extrabold text-[var(--primary)] underline">{t('alInstallHow')}</Link>
              </div>
            ) : push !== 'unsupported' && (
              <button onClick={turnOnPush} disabled={pushOk} className={cn('btn min-h-12 w-full justify-start px-4 text-sm', pushOk ? 'bg-emerald-600 text-white' : push === 'denied' ? 'bg-rose-600 text-white' : 'bg-amber-500 text-white')}>
                {pushOk ? <Check className="size-5" /> : push === 'denied' ? <BellOff className="size-5" /> : <BellRing className="size-5" />}
                <span className="flex-1 text-start">{pushOk ? t('alPushOk') : push === 'denied' ? t('alPushDenied') : t('alPushOn')}</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* ringing */}
      {ring && (
        <div className="fixed inset-x-0 bottom-[calc(var(--nav-h,64px)+var(--sab)+12px)] z-[70] px-4 md:bottom-6 md:start-auto md:end-6 md:w-96" role="alertdialog" aria-live="assertive">
          <div className="pop-in overflow-hidden rounded-3xl bg-blue-600 text-white shadow-2xl shadow-blue-600/40 ring-4 ring-blue-300/60">
            <div className="flex items-center gap-3 p-4">
              <span className="relative grid size-14 shrink-0 place-items-center rounded-2xl bg-white/15">
                <span className="absolute inset-0 animate-ping rounded-2xl bg-white/20" />
                <Package className="size-7" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-black">{t('alNewOrder')}</p>
                <p className="truncate text-sm font-bold opacity-90" dir="ltr">{ring.map(n => `#${n}`).join(' · ')}</p>
              </div>
            </div>
            <button onClick={() => {
              ring.forEach(no => seen.current.add(`#${no}`))
              waiting?.forEach(o => { if (ring.includes(o.order_no)) seen.current.add(o.id) })
              remember(); setRing(null); onOpen()
            }} className="btn min-h-14 w-full rounded-none bg-white text-base font-black text-blue-700">
              <Check className="size-5" />{t('alSeen')}
            </button>
          </div>
        </div>
      )}
    </>
  )
}
