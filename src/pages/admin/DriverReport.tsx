import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileSpreadsheet, Star, Timer, Truck } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { placeLabel } from '../../lib/iraq'
import { cn } from '../../lib/format'
import { ErrorBox, Skeleton, Spinner } from '../../components/ui'

interface Row { id: string; full_name: string | null; phone: string | null; delivered: number; collected: number; delivery_fees: number; settled: number; cash_now: number; avg_minutes: number | null; rating_avg: number | null; rating_count: number }
interface Line { order_no: number; driver: string | null; customer: string | null; city: string | null; total: number; delivery_fee: number; collected: number | null; accepted_at: string | null; picked_up_at: string | null; delivered_at: string; minutes: number | null; app: number | null; delivery: number | null; trust: number | null; comment: string | null }
type Period = 'today' | 'week' | 'month' | 'last' | 'custom'

const day0 = (d = new Date()) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
const iso = (d: Date) => d.toISOString().slice(0, 10)
// amounts in the small boxes: digits only (the currency is in the label) so big sums fit on a phone
const num = (n: number) => Math.round(n).toLocaleString('en-US')

/** Admin → Drivers → Report: each driver's deliveries, cash, speed and ratings for a period, with Excel export. */
export default function DriverReport() {
  const { t, lang } = usePrefs()
  const toast = useToast()
  const [period, setPeriod] = useState<Period>('month')
  const [custom, setCustom] = useState({ from: iso(new Date(Date.now() - 6 * 864e5)), to: iso(new Date()) })
  const [data, setData] = useState<{ drivers: Row[]; rows: Line[] } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)

  const range = useMemo(() => {
    const now = new Date(), today = day0()
    if (period === 'today') return { from: today, to: new Date(today.getTime() + 864e5) }
    if (period === 'week') return { from: new Date(today.getTime() - 6 * 864e5), to: new Date(today.getTime() + 864e5) }
    if (period === 'month') return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: new Date(today.getTime() + 864e5) }
    if (period === 'last') return { from: new Date(now.getFullYear(), now.getMonth() - 1, 1), to: new Date(now.getFullYear(), now.getMonth(), 1) }
    return { from: day0(new Date(custom.from)), to: new Date(day0(new Date(custom.to)).getTime() + 864e5) }
  }, [period, custom])

  const load = useCallback(async () => {
    setData(null); setError(null)
    const { data, error } = await supabase.rpc('driver_report', { p_from: range.from.toISOString(), p_to: range.to.toISOString() })
    if (error) setError(error.message); else setData(data as { drivers: Row[]; rows: Line[] })
  }, [range])
  useEffect(() => { load() }, [load])

  const fmtDate = (d: Date) => d.toLocaleDateString(lang === 'en' ? 'en-GB' : 'ar-IQ', { day: 'numeric', month: 'short', year: 'numeric', numberingSystem: 'latn' } as Intl.DateTimeFormatOptions)
  const periodLabel = `${fmtDate(range.from)} – ${fmtDate(new Date(range.to.getTime() - 1))}`
  const totals = useMemo(() => (data?.drivers ?? []).reduce((s, d) => ({ delivered: s.delivered + Number(d.delivered), collected: s.collected + Number(d.collected), settled: s.settled + Number(d.settled) }), { delivered: 0, collected: 0, settled: 0 }), [data])

  async function exportExcel() {
    if (!data) return
    setExporting(true)
    try {
      const { buildXlsx, saveFile } = await import('../../lib/xlsx')
      const rtl = lang !== 'en'
      const dt = (s: string | null) => s ? new Date(s).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' }) : ''
      const blob = buildXlsx([
        { name: t('drvRepSummary'), rtl, widths: [26, 16, 14, 16, 16, 16, 16, 14, 12, 12], rows: [
          [t('drvRepPeriod'), periodLabel],
          [],
          [t('driverLabel'), t('phone'), t('drvDelivered'), t('collected'), t('deliveryFee'), t('drvTotalSettled'), t('drvCash'), `${t('drvAvgTime')} (${t('drvMin')})`, t('drvRating'), t('drvRepRatings')],
          ...data.drivers.map(d => [d.full_name ?? '', d.phone ? `+${d.phone}` : '', Number(d.delivered), Number(d.collected), Number(d.delivery_fees), Number(d.settled), Number(d.cash_now), d.avg_minutes ?? '', d.rating_avg ?? '', Number(d.rating_count)]),
          [],
          [t('total'), '', totals.delivered, totals.collected, data.drivers.reduce((s, d) => s + Number(d.delivery_fees), 0), totals.settled]
        ] },
        { name: t('drvHistory'), rtl, widths: [10, 22, 22, 14, 14, 12, 14, 17, 17, 17, 10, 8, 8, 8, 40], rows: [
          [t('order'), t('driverLabel'), t('customer'), t('city'), t('total'), t('deliveryFee'), t('collected'), t('drvRepAccepted'), t('drvRepPicked'), t('drvRepDelivered'), t('drvMin'), t('rateApp'), t('rateProcess'), t('rateTrust'), t('rateComment')],
          ...data.rows.map(r => [r.order_no, r.driver ?? '', r.customer ?? '', placeLabel(r.city, lang) || r.city || '', Number(r.total), Number(r.delivery_fee), r.collected ?? '', dt(r.accepted_at), dt(r.picked_up_at), dt(r.delivered_at), r.minutes ?? '', r.app ?? '', r.delivery ?? '', r.trust ?? '', r.comment ?? ''])
        ] }
      ])
      await saveFile(blob, `sanad-drivers-${iso(range.from)}_${iso(new Date(range.to.getTime() - 1))}.xlsx`)
    } catch (e) { toast((e as Error).message, 'error') }
    setExporting(false)
  }

  const chips: [Period, string][] = [['today', t('drvToday')], ['week', t('drvRepWeek')], ['month', t('drvRepMonth')], ['last', t('drvRepLastMonth')], ['custom', t('drvRepCustom')]]

  return (
    <div className="space-y-3">
      <div className="no-scrollbar -mx-[var(--gutter)] flex gap-2 overflow-x-auto px-[var(--gutter)]">
        {chips.map(([k, label]) => (
          <button key={k} onClick={() => setPeriod(k)} className={cn('filter-chip shrink-0', period === k && '!border-transparent !bg-[var(--primary)] !text-[var(--on-primary)]')}>{label}</button>
        ))}
      </div>
      {period === 'custom' && (
        <div className="grid grid-cols-2 gap-2">
          <input type="date" value={custom.from} max={custom.to} onChange={e => setCustom({ ...custom, from: e.target.value })} className="field" />
          <input type="date" value={custom.to} min={custom.from} onChange={e => setCustom({ ...custom, to: e.target.value })} className="field" />
        </div>
      )}
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-bold text-2">{periodLabel}</p>
        <button disabled={!data || exporting} onClick={exportExcel} className="btn min-h-11 bg-emerald-600 px-4 text-sm text-white">
          {exporting ? <Spinner className="size-4" /> : <FileSpreadsheet className="size-4" />}Excel
        </button>
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!data && !error && <Skeleton className="h-64 rounded-3xl" />}
      {data && (
        <>
          <section className="grid grid-cols-3 gap-2">
            {[[t('drvDelivered'), String(totals.delivered)], [`${t('collected')} (${lang === 'en' ? 'IQD' : 'د.ع'})`, num(totals.collected)], [`${t('drvTotalSettled')} (${lang === 'en' ? 'IQD' : 'د.ع'})`, num(totals.settled)]].map(([l, v]) => (
              <div key={l} className="card p-3"><p className="text-[15px] font-black tabular-nums" dir="ltr">{v}</p><p className="text-[11px] font-semibold leading-4 text-2">{l}</p></div>
            ))}
          </section>
          {data.drivers.length === 0 ? <p className="card p-6 text-center text-sm text-2">{t('drvNone')}</p> : (
            <ul className="space-y-2">
              {data.drivers.map(d => (
                <li key={d.id} className="card p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-extrabold">{d.full_name || '—'}</p>
                    <span className="flex shrink-0 items-center gap-1 text-xs font-bold text-2"><Truck className="size-4" /><b className="text-[var(--text)]" dir="ltr">{d.delivered}</b></span>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-1 text-center text-[11px]">
                    <div className="rounded-xl surface-2 p-1.5"><b className="block text-[11px] tabular-nums" dir="ltr">{num(Number(d.collected))}</b>{t('collected')}</div>
                    <div className="rounded-xl surface-2 p-1.5"><b className="block text-[11px] tabular-nums" dir="ltr">{num(Number(d.settled))}</b>{t('drvTotalSettled')}</div>
                    <div className="rounded-xl surface-2 p-1.5"><b className="flex items-center justify-center gap-0.5 text-xs" dir="ltr"><Timer className="size-3" />{d.avg_minutes ?? '—'}</b>{t('drvMin')}</div>
                    <div className="rounded-xl surface-2 p-1.5"><b className="flex items-center justify-center gap-0.5 text-xs" dir="ltr"><Star className="size-3 text-amber-500" fill="currentColor" />{d.rating_avg ?? '—'}</b>{d.rating_count} {t('drvRepRatings')}</div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
