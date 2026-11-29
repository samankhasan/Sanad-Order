import { useEffect, useRef, useState } from 'react'
import { Bell, MapPin, Play, ShoppingBag, Truck, X } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { isNative } from '../../lib/push'
import { PageHeader } from '../../components/ui'
import { cn } from '../../lib/format'

// The videos are on the website only (not inside the Android app, to keep it small).
const VIDEO_BASE = isNative ? 'https://samankhasan.github.io/Sanad-Order/videos/' : `${import.meta.env.BASE_URL}videos/`

const VIDEOS = [
  { id: 'order', icon: ShoppingBag, color: '#e10e19', secs: 38 },
  { id: 'address', icon: MapPin, color: '#0284d6', secs: 51 },
  { id: 'track', icon: Truck, color: '#4fa62f', secs: 72 },
  { id: 'notify', icon: Bell, color: '#f36f21', secs: 44 }
] as const

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`

/** Account → Tutorial videos: short screen recordings of the app with captions, in the app language. */
export default function Tutorials() {
  const { t, lang } = usePrefs()
  const [playing, setPlaying] = useState<(typeof VIDEOS)[number] | null>(null)
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => { if (playing) setTimeout(() => video.current?.play().catch(() => {}), 150) }, [playing])

  return (
    <div>
      <PageHeader back title={t('tutTitle')} />
      <div className="page-narrow px-g space-y-3 pb-8">
        <p className="px-1 text-sm leading-6 text-2">{t('tutIntro')}</p>
        <div className="grid grid-cols-2 gap-3">
          {VIDEOS.map(v => (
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
                  <p className="text-sm font-extrabold leading-tight">{t(`tut_${v.id}` as const)}</p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-4 text-2">{t(`tut_${v.id}_hint` as const)}</p>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* full-screen player */}
      {playing && (
        <div className="fixed inset-0 z-[80] flex flex-col bg-black fade-in" role="dialog" aria-modal="true" aria-label={t(`tut_${playing.id}` as const)}>
          <div className="flex items-center gap-3 px-4 pb-2 pt-[calc(var(--sat)+10px)] text-white">
            <p className="min-w-0 flex-1 truncate font-extrabold">{t(`tut_${playing.id}` as const)}</p>
            <button onClick={() => setPlaying(null)} aria-label={t('close')} className="grid size-11 place-items-center rounded-full bg-white/15 active:bg-white/25"><X className="size-5" /></button>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center pb-[calc(var(--sab)+8px)]">
            <video ref={video} key={playing.id} controls playsInline preload="metadata" poster={`${VIDEO_BASE}${playing.id}-${lang}.jpg`}
              className={cn('max-h-full max-w-full rounded-2xl bg-black')}>
              <source src={`${VIDEO_BASE}${playing.id}-${lang}.mp4`} type="video/mp4" />
            </video>
          </div>
        </div>
      )}
    </div>
  )
}
