import { useEffect, useRef, useState } from 'react'
import { Banknote, Bell, Bike, ClipboardList, FileText, MapPin, PackagePlus, Play, ShoppingBag, Truck, X } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useAuth } from '../../context/AuthContext'
import { isNative } from '../../lib/push'
import { PageHeader } from '../../components/ui'

// The videos and PDF guides are on the website only (not inside the Android app, to keep it small).
const VIDEO_BASE = isNative ? 'https://samankhasan.github.io/Sanad-Order/videos/' : `${import.meta.env.BASE_URL}videos/`

type Video = { id: string; icon: typeof Play; color: string; secs: number }
const CUSTOMER: Video[] = [
  { id: 'order', icon: ShoppingBag, color: '#e10e19', secs: 38 },
  { id: 'address', icon: MapPin, color: '#0284d6', secs: 51 },
  { id: 'track', icon: Truck, color: '#4fa62f', secs: 72 },
  { id: 'notify', icon: Bell, color: '#f36f21', secs: 44 }
]
const DRIVER: Video[] = [
  { id: 'driver', icon: Bike, color: '#2563eb', secs: 59 },
  { id: 'notify', icon: Bell, color: '#f36f21', secs: 44 }
]
const ADMIN: Video[] = [
  { id: 'admin-order', icon: ClipboardList, color: '#0b1220', secs: 53 },
  { id: 'admin-cash', icon: Banknote, color: '#16a34a', secs: 33 },
  { id: 'admin-product', icon: PackagePlus, color: '#7c3aed', secs: 46 },
  { id: 'admin-fees', icon: Truck, color: '#f36f21', secs: 28 }
]
const OPERATOR: Video[] = ADMIN.filter(v => v.id === 'admin-order' || v.id === 'admin-product')

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
const key = (id: string) => `tut_${id.replace('-', '_')}`

/** Account → Tutorial videos: short screen recordings of the app with captions, in the app language —
 *  the videos for the member's role first (driver / admin), and a printable PDF guide for staff. */
export default function Tutorials() {
  const { t, lang } = usePrefs()
  const { isAdmin, isOperator, isDriver } = useAuth()
  const [playing, setPlaying] = useState<Video | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => { if (playing) setTimeout(() => video.current?.play().catch(() => {}), 150) }, [playing])

  const own = isDriver ? DRIVER : isAdmin ? ADMIN : isOperator ? OPERATOR : null
  const guide = isDriver ? 'driver' : isAdmin || isOperator ? 'admin' : null
  const tt = (k: string) => t(k as Parameters<typeof t>[0])

  const grid = (list: Video[]) => (
    <div className="grid grid-cols-2 gap-3">
      {list.map(v => (
        <button key={v.id} onClick={() => setPlaying(v)} className="card rise group overflow-hidden text-start transition active:scale-[.98]">
          <div className="relative aspect-[3/4] overflow-hidden bg-[var(--surface-2)]">
            <img src={`${VIDEO_BASE}${v.id}-${lang}.jpg`} alt="" loading="lazy" className="size-full object-cover object-top transition duration-500 group-hover:scale-105" />
            <span className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/0 to-black/0" />
            <span className="absolute left-1/2 top-1/2 grid size-14 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-white/95 shadow-xl">
              <Play className="ms-1 size-6 text-[#0b1220]" fill="currentColor" />
            </span>
            <span className="absolute bottom-2 end-2 rounded-lg bg-black/70 px-1.5 py-0.5 text-[11px] font-bold text-white" dir="ltr">{mmss(v.secs)}</span>
          </div>
          <div className="flex items-start gap-2 p-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl text-white" style={{ background: v.color }}><v.icon className="size-4" /></span>
            <div className="min-w-0">
              <p className="text-sm font-extrabold leading-tight">{tt(key(v.id))}</p>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-2">{tt(`${key(v.id)}_hint`)}</p>
            </div>
          </div>
        </button>
      ))}
    </div>
  )

  return (
    <div>
      <PageHeader back title={t('tutTitle')} />
      <div className="page-narrow px-g space-y-4 pb-8">
        <p className="px-1 text-sm leading-6 text-2">{t('tutIntro')}</p>

        {guide && (
          <a href={`${VIDEO_BASE}guide-${guide}-${lang}.pdf`} target="_blank" rel="noreferrer" className="card flex items-center gap-3 p-4 transition active:scale-[.99]">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-rose-600 text-white"><FileText className="size-6" /></span>
            <span className="min-w-0 flex-1">
              <span className="block font-extrabold">{guide === 'driver' ? t('tutGuideDriver') : t('tutGuideAdmin')}</span>
              <span className="block text-xs text-2">{t('tutGuideHint')}</span>
            </span>
            <span className="chip shrink-0 bg-rose-50 text-xs font-black text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">PDF</span>
          </a>
        )}

        {own && <>
          <h2 className="px-1 text-xs font-extrabold uppercase tracking-wide text-2">{isDriver ? t('role_driver') : t('tutForStaff')}</h2>
          {grid(own)}
          {!isDriver && <h2 className="px-1 pt-2 text-xs font-extrabold uppercase tracking-wide text-2">{t('tutForCustomers')}</h2>}
        </>}
        {!isDriver && grid(CUSTOMER)}
      </div>

      {/* full-screen player */}
      {playing && (
        <div className="fixed inset-0 z-[80] flex flex-col bg-black fade-in" role="dialog" aria-modal="true" aria-label={tt(key(playing.id))}>
          <div className="flex items-center gap-3 px-4 pb-2 pt-[calc(var(--sat)+10px)] text-white">
            <p className="min-w-0 flex-1 truncate font-extrabold">{tt(key(playing.id))}</p>
            <button onClick={() => setPlaying(null)} aria-label={t('close')} className="grid size-11 place-items-center rounded-full bg-white/15 active:bg-white/25"><X className="size-5" /></button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center pb-[calc(var(--sab)+8px)]">
            <video ref={video} key={playing.id} controls playsInline preload="metadata" poster={`${VIDEO_BASE}${playing.id}-${lang}.jpg`} className="max-h-full max-w-full rounded-2xl bg-black">
              <source src={`${VIDEO_BASE}${playing.id}-${lang}.mp4`} type="video/mp4" />
            </video>
          </div>
        </div>
      )}
    </div>
  )
}
