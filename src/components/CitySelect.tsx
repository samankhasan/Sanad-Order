import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, MapPin, Search, X } from 'lucide-react'
import { usePrefs } from '../context/PrefsContext'
import { IRAQ, placeLabel } from '../lib/iraq'
import { cn } from '../lib/format'
import { Sheet } from './ui'

/** Arabic / Kurdish / Latin letters that people type interchangeably → one form, so "اربيل", "ئەربیل", "erbil" all match */
const norm = (s: string) => s.toLowerCase()
  .replace(/[ًٌٍَُِّْـ]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ئ/g, 'ا')
  .replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[ةه]/g, 'ە').replace(/ۆ/g, 'و').replace(/[ڕ]/g, 'ر').replace(/[ڵ]/g, 'ل').replace(/ێ/g, 'ی')
  .replace(/[\s\-'’.]/g, '')

/** City picker: a field that opens a searchable, governorate-grouped list (type in Kurdish, Arabic or English). */
export default function CitySelect({ value, onChange, required, withIcon, className }: { value: string; onChange: (v: string) => void; required?: boolean; withIcon?: boolean; className?: string }) {
  const { t, lang } = usePrefs()
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => { if (open) { setQ(''); setTimeout(() => input.current?.focus(), 250) } }, [open])

  const groups = useMemo(() => {
    const s = norm(q.trim())
    if (!s) return IRAQ
    return IRAQ.map(g => {
      const govHit = [g.ku, g.ar, g.en].some(n => norm(n).includes(s))
      return { ...g, places: govHit ? g.places : g.places.filter(p => [p.ku, p.ar, p.en].some(n => norm(n).includes(s))) }
    }).filter(g => g.places.length)
  }, [q])

  const label = value ? placeLabel(value, lang) || value : ''
  const pick = (v: string) => { onChange(v); setOpen(false) }

  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-label={t('selectCity')}
        className={cn('field flex items-center text-start', withIcon && 'ps-12', !value && 'text-[var(--text-2)]', className)}>
        {withIcon && <MapPin className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-2" />}
        <span className="min-w-0 flex-1 truncate">{label || t('chooseCity')}</span>
        <ChevronDown className="size-4 shrink-0 text-2" />
      </button>
      {/* keeps the browser's "please fill in this field" check working for required forms */}
      {required && <input tabIndex={-1} aria-hidden="true" required value={value} onChange={() => {}} className="pointer-events-none absolute inset-x-0 bottom-0 h-px w-full opacity-0" />}

      <Sheet open={open} onClose={() => setOpen(false)}>
        <div className="sticky top-5 z-10 space-y-3 surface px-4 pb-3 pt-1 sm:top-0 sm:pt-5">
          <h2 className="text-lg font-extrabold">{t('selectCity')}</h2>
          <div className="relative">
            <Search className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-2" />
            <input ref={input} type="text" inputMode="search" value={q} onChange={e => setQ(e.target.value)} placeholder={t('searchCity')} aria-label={t('searchCity')}
              className="field ps-12 pe-11" enterKeyHint="search" autoComplete="off" />
            {q && <button type="button" onClick={() => { setQ(''); input.current?.focus() }} aria-label="clear" className="absolute inset-y-0 end-1 grid w-10 place-items-center text-2"><X className="size-4" /></button>}
          </div>
        </div>
        <div className="px-2 pb-4">
          {groups.length === 0 && <p className="px-4 py-10 text-center text-sm text-2">{t('noCityFound')}</p>}
          {groups.map(g => (
            <section key={g.en} className="mb-2">
              <h3 className="px-3 pb-1 pt-2 text-[11px] font-extrabold uppercase tracking-wide text-2">{g[lang]}</h3>
              <ul>
                {g.places.map(pl => {
                  const on = pl.en === value
                  return (
                    <li key={g.en + pl.en}>
                      <button type="button" onClick={() => pick(pl.en)}
                        className={cn('flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-start text-[15px] transition active:bg-[var(--surface-2)]', on && 'bg-[var(--surface-2)] font-extrabold')}>
                        <MapPin className={cn('size-4 shrink-0', on ? 'text-brand' : 'text-2')} />
                        <span className="min-w-0 flex-1 truncate">{pl[lang]}</span>
                        {lang !== 'en' && <span className="shrink-0 text-xs text-2" dir="ltr">{pl.en}</span>}
                        {on && <Check className="size-5 shrink-0 text-brand" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </div>
      </Sheet>
    </div>
  )
}
