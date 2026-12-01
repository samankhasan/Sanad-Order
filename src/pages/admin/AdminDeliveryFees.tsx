import { useEffect, useMemo, useState } from 'react'
import { Building2, Globe2, MapPin, Mountain, Save, Search, Truck } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { useDeliveryZones } from '../../lib/data'
import { IRAQ } from '../../lib/iraq'
import { cn, money } from '../../lib/format'
import { Skeleton, Spinner } from '../../components/ui'
import type { DeliveryZone } from '../../lib/types'

const ICON: Record<string, typeof Building2> = { erbil: Building2, kurdistan: Mountain, iraq: Globe2 }
const COLOR: Record<string, string> = { erbil: '#0284d6', kurdistan: '#4fa62f', iraq: '#f36f21' }

/** Admin → Delivery fees: the fee of each zone, and which zone every city is in. */
export default function AdminDeliveryFees() {
  const { t, lang } = usePrefs()
  const toast = useToast()
  const { zones, places, reload } = useDeliveryZones()
  const [fees, setFees] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)
  const [q, setQ] = useState('')
  useEffect(() => { if (zones) setFees(Object.fromEntries(zones.map(z => [z.code, String(Math.round(Number(z.fee)))]))) }, [zones])

  const zName = (z: DeliveryZone) => lang === 'ar' ? z.name_ar : lang === 'en' ? z.name_en : z.name_ku
  const changed = zones?.some(z => String(Math.round(Number(z.fee))) !== fees[z.code])

  async function saveFees() {
    if (!zones) return
    setBusy('fees')
    for (const z of zones) {
      const v = Math.max(0, Math.round(Number(fees[z.code] || 0)))
      if (v !== Math.round(Number(z.fee))) {
        const { error } = await supabase.from('delivery_zones').update({ fee: v }).eq('code', z.code)
        if (error) { toast(error.message, 'error'); setBusy(null); return }
      }
    }
    setBusy(null); toast(t('dfSaved')); reload()
  }
  async function moveCity(city: string, zone: string) {
    setBusy(city)
    const { error } = await supabase.from('delivery_places').update({ zone }).eq('city', city)
    setBusy(null)
    if (error) toast(error.message, 'error'); else reload()
  }

  const groups = useMemo(() => {
    const s = q.trim().toLowerCase()
    return IRAQ.map(g => ({ g, places: g.places.filter(p => !s || [p.en, p.ku, p.ar, g.en, g.ku, g.ar].some(n => n.toLowerCase().includes(s))) })).filter(x => x.places.length)
  }, [q])

  if (!zones || !places) return <div className="space-y-3"><Skeleton className="h-48 rounded-3xl" /><Skeleton className="h-96 rounded-3xl" /></div>

  return (
    <div className="space-y-4 pb-8">
      <p className="flex items-start gap-2 rounded-2xl surface-2 p-3 text-sm leading-6 text-2"><Truck className="mt-1 size-4 shrink-0" />{t('dfIntro')}</p>

      {/* zone fees */}
      <section className="card p-4">
        <h2 className="mb-3 font-extrabold">{t('dfZones')}</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {zones.map(z => {
            const Icon = ICON[z.code] ?? MapPin
            const count = Object.values(places).filter(v => v === z.code).length
            return (
              <label key={z.code} className="block rounded-2xl border-2 p-3" style={{ borderColor: COLOR[z.code] + '55' }}>
                <span className="flex items-center gap-2">
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl text-white" style={{ background: COLOR[z.code] ?? '#64748b' }}><Icon className="size-5" /></span>
                  <span className="min-w-0 text-sm font-extrabold leading-tight">{zName(z)}<span className="block text-[11px] font-semibold text-2">{count} {t('dfCities')}</span></span>
                </span>
                <span className="relative mt-3 block">
                  <input inputMode="numeric" dir="ltr" value={fees[z.code] ?? ''} onChange={e => setFees({ ...fees, [z.code]: e.target.value.replace(/[^\d]/g, '') })}
                    className="field pe-16 text-center text-xl font-black tabular-nums" aria-label={zName(z)} />
                  <span className="pointer-events-none absolute end-4 top-1/2 -translate-y-1/2 text-xs font-bold text-2">{lang === 'en' ? 'IQD' : 'د.ع'}</span>
                </span>
                <span className="mt-1 block text-center text-[11px] font-semibold text-2" dir="ltr">{Number(fees[z.code] || 0) === 0 ? t('dfFree') : money(Number(fees[z.code] || 0), lang)}</span>
              </label>
            )
          })}
        </div>
        <button disabled={!changed || busy === 'fees'} onClick={saveFees} className="btn btn-primary mt-3 min-h-12 w-full">
          {busy === 'fees' ? <Spinner className="size-5" /> : <Save className="size-5" />}{t('save')}
        </button>
      </section>

      {/* cities → zone */}
      <section className="card p-4">
        <h2 className="font-extrabold">{t('dfCities')}</h2>
        <p className="mb-3 text-xs text-2">{t('dfCitiesHint')}</p>
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-2" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('searchCity')} className="field ps-12" />
        </div>
        <div className="space-y-4">
          {groups.map(({ g, places: ps }) => (
            <div key={g.en}>
              <p className="mb-1 px-1 text-[11px] font-extrabold uppercase tracking-wide text-2">{g[lang]}</p>
              <ul className="divide-y divide-[var(--border)] rounded-2xl border border-theme">
                {ps.map(p => {
                  const cur = places[p.en.toLowerCase()] ?? 'iraq'
                  return (
                    <li key={p.en} className="flex flex-wrap items-center gap-2 px-3 py-2">
                      <span className="min-w-0 flex-1 truncate text-sm font-bold">{p[lang]}</span>
                      <span className="grid grid-cols-3 gap-1 rounded-xl surface-2 p-1">
                        {zones.map(z => (
                          <button key={z.code} disabled={busy === p.en} onClick={() => cur !== z.code && moveCity(p.en, z.code)} aria-pressed={cur === z.code}
                            className={cn('min-h-9 rounded-lg px-2 text-[11px] font-extrabold transition', cur === z.code ? 'text-white shadow' : 'text-2')}
                            style={cur === z.code ? { background: COLOR[z.code] } : undefined} title={zName(z)}>
                            {busy === p.en && cur !== z.code ? '…' : <span dir="ltr">{Math.round(Number(z.fee)).toLocaleString('en-US')}</span>}
                          </button>
                        ))}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
