import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { BookOpen, Camera, Trash2, X, Languages, Store } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useToast } from '../../context/ToastContext'
import { useCategories, useSubcategories } from '../../lib/data'
import { subName } from './AdminCategories'
import { notify } from '../../lib/push'
import { supabase } from '../../lib/supabase'
import { PRESETS, uploadOptimized } from '../../lib/image'
import { Sheet, Spinner } from '../../components/ui'
import { cn } from '../../lib/format'
import { UNITS, type Product } from '../../lib/types'

type TField = 'description' | 'usage'

export default function ProductForm({ product, defaultCategory, onClose, onSaved }: { product: Product | null; defaultCategory: string; onClose: () => void; onSaved: () => void }) {
  const { t, catName, lang } = usePrefs()
  const toast = useToast()
  const { categories } = useCategories()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<'save' | 'upload' | 'delete' | null>(null)
  const [f, setF] = useState({
    category_id: product?.category_id ?? defaultCategory,
    subcategory_id: product?.subcategory_id ?? '',
    name: product?.name ?? '',
    description: product?.description ?? '',
    description_ar: product?.description_ar ?? '',
    description_en: product?.description_en ?? '',
    usage: product?.usage ?? '',
    usage_ar: product?.usage_ar ?? '',
    usage_en: product?.usage_en ?? '',
    coats: product?.coats ? String(product.coats) : '',
    dry_hours: product?.dry_hours != null ? String(Number(product.dry_hours)) : '',
    coverage: product?.coverage ?? '',
    video_url: product?.video_url ?? '',
    sku: product?.sku ?? '',
    size: product?.size ?? '',
    unit: product?.unit ?? 'piece',
    price: product ? String(product.price) : '',
    image_url: product?.image_url ?? '',
    in_stock: product?.in_stock ?? true,
    is_active: product?.is_active ?? true,
    sort_order: product?.sort_order ?? 0
  })
  // shop (wholesale) price: kept in its own table that only staff and shop-owner members can read; empty = the normal price
  const { isAdmin } = useAuth()
  const [wsPrice, setWsPrice] = useState('')
  useEffect(() => {
    if (!isAdmin) return
    if (product) supabase.from('product_wholesale').select('price').eq('product_id', product.id).maybeSingle().then(({ data }) => { if (data) setWsPrice(String(Number(data.price))) })
  }, [isAdmin, product])
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(s => ({ ...s, [k]: v }))
  const { subcategories } = useSubcategories(f.category_id, { includeHidden: true })
  // description: written in Kurdish, Arabic and English filled in by machine translation (editable)
  // (the usage guide works the same way)
  const [descLang, setDescLang] = useState<'ku' | 'ar' | 'en'>('ku')
  const [usageLang, setUsageLang] = useState<'ku' | 'ar' | 'en'>('ku')
  const [translatingField, setTranslating] = useState<TField | null>(null)
  const translating = translatingField === 'description'
  async function translateField(field: TField, targets: ('ar' | 'en')[]) {
    if (!f[field].trim() || !targets.length) return {}
    setTranslating(field)
    try {
      const { data, error } = await supabase.functions.invoke('translate', { body: { text: f[field], from: 'ckb', to: targets } })
      if (error || data?.error) throw new Error(data?.error || error?.message)
      const out: Partial<Record<'ar' | 'en', string>> = {}
      targets.forEach(l => { if (data[l]) out[l] = String(data[l]) })
      setF(s => ({ ...s, ...(out.ar ? { [`${field}_ar`]: out.ar } : {}), ...(out.en ? { [`${field}_en`]: out.en } : {}) }))
      return out
    } catch {
      toast(t('translateFailed'), 'error')
      return {}
    } finally { setTranslating(null) }
  }
  const translateDesc = (targets: ('ar' | 'en')[]) => translateField('description', targets)

  async function upload(file: File) {
    setBusy('upload')
    try {
      set('image_url', await uploadOptimized(file, f.category_id, PRESETS.product))
    } catch (e) { toast((e as Error).message, 'error') }
    setBusy(null)
  }

  async function save() {
    if (!f.name.trim() || !f.category_id) return
    setBusy('save')
    // Arabic / English left empty → translate them from the Kurdish before saving
    const missing = (['ar', 'en'] as const).filter(l => !f[l === 'ar' ? 'description_ar' : 'description_en'].trim())
    const auto = f.description.trim() && missing.length ? await translateDesc([...missing]) : {}
    const uMissing = (['ar', 'en'] as const).filter(l => !f[l === 'ar' ? 'usage_ar' : 'usage_en'].trim())
    const uAuto = f.usage.trim() && uMissing.length ? await translateField('usage', [...uMissing]) : {}
    const video = f.video_url.trim()
    if (video && !/^https:\/\//i.test(video)) { setBusy(null); toast(t('videoUrlHttps'), 'error'); return }
    const payload = { ...f, subcategory_id: f.subcategory_id || null, price: Number(f.price) || 0, name: f.name.trim(), description: f.description || null,
      description_ar: (f.description_ar || auto.ar || '').trim() || null, description_en: (f.description_en || auto.en || '').trim() || null,
      usage: f.usage.trim() || null, usage_ar: (f.usage_ar || uAuto.ar || '').trim() || null, usage_en: (f.usage_en || uAuto.en || '').trim() || null,
      coats: Number(f.coats) || null, dry_hours: f.dry_hours.trim() === '' ? null : Math.max(0, Number(f.dry_hours) || 0),
      coverage: f.coverage.trim().slice(0, 40) || null, video_url: video || null,
      sku: f.sku || null, size: f.size || null, image_url: f.image_url || null }
    const { data: saved, error } = product
      ? await supabase.from('products').update(payload).eq('id', product.id).select('id').single()
      : await supabase.from('products').insert(payload).select('id').single()
    if (!error && isAdmin && saved) {
      const ws = wsPrice.trim() ? Number(wsPrice) : null
      const { error: wErr } = ws != null && ws > 0
        ? await supabase.from('product_wholesale').upsert({ product_id: saved.id, price: ws, updated_at: new Date().toISOString() })
        : await supabase.from('product_wholesale').delete().eq('product_id', saved.id)
      if (wErr) toast(wErr.message, 'error')
    }
    setBusy(null)
    if (error) { toast(error.message, 'error'); return }
    // back in stock → push to the members who asked to be told (their in-app notification is written by the database)
    if (product && !product.in_stock && payload.in_stock) {
      const r = await notify({ action: 'back_in_stock', product_id: product.id }) as { data?: { members?: number } } | void
      const n = r && r.data?.members
      toast(n ? `${t('saved')} · ${t('stockAlertSent').replace('{n}', String(n))}` : t('saved'))
    } else toast(t('saved'))
    onSaved()
  }

  async function remove() {
    if (!product || !confirm(t('confirmDelete'))) return
    setBusy('delete')
    const { error } = await supabase.from('products').delete().eq('id', product.id)
    setBusy(null)
    if (error) toast(error.message, 'error'); else onSaved()
  }

  return (
    <Sheet open onClose={onClose}>
      <div className="flex items-center justify-between px-5 pt-3">
        <h2 className="text-xl font-extrabold">{product ? t('editProduct') : t('newProduct')}</h2>
        <button aria-label="close" onClick={onClose} className="grid size-10 place-items-center rounded-xl surface-2"><X className="size-5" /></button>
      </div>
      <div className="space-y-4 p-5">
        <div>
          <p className="label">{t('category')}</p>
          <div className="grid grid-cols-2 gap-2">
            {categories?.map(c => (
              <button key={c.id} onClick={() => setF(s => ({ ...s, category_id: c.id, subcategory_id: '' }))} className={cn('btn py-2.5 text-sm', f.category_id === c.id ? 'text-white' : 'btn-ghost')} style={f.category_id === c.id ? { background: c.accent } : undefined}>{catName(c)}</button>
            ))}
          </div>
        </div>

        {subcategories && subcategories.length > 0 && (
          <div>
            <p className="label">{t('category2')}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" aria-pressed={!f.subcategory_id} onClick={() => set('subcategory_id', '')} className="filter-chip">{t('noCategory')}</button>
              {subcategories.map(s => (
                <button type="button" key={s.id} aria-pressed={f.subcategory_id === s.id} onClick={() => set('subcategory_id', s.id)} className="filter-chip">{subName(s, lang)}</button>
              ))}
            </div>
          </div>
        )}

        <div>
          <p className="label">{t('image')}</p>
          <div className="flex items-center gap-3">
            <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-2xl border border-theme bg-white">
              {busy === 'upload' ? <Spinner className="text-gray-400" /> : f.image_url ? <img src={f.image_url} alt="" className="size-full object-contain p-1" /> : <Camera className="size-7 text-gray-300" />}
            </div>
            <div className="flex flex-col gap-2">
              <button onClick={() => fileRef.current?.click()} className="btn btn-ghost py-2.5 text-sm"><Camera className="size-4" />{t('uploadImage')}</button>
              {f.image_url && <button onClick={() => set('image_url', '')} className="text-xs font-bold text-rose-600">{t('delete')}</button>}
            </div>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { const file = e.target.files?.[0]; if (file) upload(file); e.target.value = '' }} />
          </div>
        </div>

        <div><label className="label">{t('name')} *</label><input className="field" value={f.name} onChange={e => set('name', e.target.value)} /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className="label">{t('price')} (IQD)</label><input className="field" dir="ltr" inputMode="decimal" value={f.price} onChange={e => set('price', e.target.value.replace(/[^\d.]/g, ''))} /></div>
          {isAdmin && (
            <div>
              <label className="label flex items-center gap-1 text-emerald-700 dark:text-emerald-400"><Store className="size-3.5" />{t('wsShopPrice')}</label>
              <input className="field" dir="ltr" inputMode="decimal" value={wsPrice} onChange={e => setWsPrice(e.target.value.replace(/[^\d.]/g, ''))}
                placeholder={f.price} />
              <p className="mt-1 text-[11px] leading-4 text-2">{t('wsPriceHint')}</p>
            </div>
          )}
          <div><label className="label">{t('sku')}</label><input className="field" dir="ltr" value={f.sku} onChange={e => set('sku', e.target.value)} /></div>
          <div><label className="label">{t('size')}</label><input className="field" placeholder="18L, 4kg, 3m…" value={f.size} onChange={e => set('size', e.target.value)} /></div>
          <div>
            <label className="label">{t('unit')}</label>
            <select className="field" value={f.unit} onChange={e => set('unit', e.target.value)}>
              {UNITS.map(u => <option key={u} value={u}>{t(`unit_${u}` as const)}</option>)}
            </select>
          </div>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label className="label !mb-0">{t('description')}</label>
            <button type="button" disabled={translating || !f.description.trim()} onClick={() => {
              if ((f.description_ar || f.description_en) && !confirm(t('retranslateConfirm'))) return
              translateDesc(['ar', 'en'])
            }} className="flex min-h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-extrabold text-[var(--primary)] disabled:opacity-40">
              {translating ? <Spinner className="size-3.5" /> : <Languages className="size-4" />}{translating ? t('translating') : t('autoTranslate')}
            </button>
          </div>
          <div className="mb-2 grid grid-cols-3 gap-1 rounded-2xl surface-2 p-1">
            {([['ku', 'کوردی', f.description], ['ar', 'العربية', f.description_ar], ['en', 'English', f.description_en]] as const).map(([k, label, val]) => (
              <button type="button" key={k} onClick={() => setDescLang(k)} className={cn('flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-bold', descLang === k ? 'surface shadow' : 'text-2')}>
                {label}{val.trim() ? <span className="size-1.5 rounded-full bg-emerald-500" /> : <span className="size-1.5 rounded-full bg-gray-300 dark:bg-gray-600" />}
              </button>
            ))}
          </div>
          {descLang === 'ku' && <textarea rows={4} dir="rtl" className="field resize-none" value={f.description} onChange={e => set('description', e.target.value)} />}
          {descLang === 'ar' && <textarea rows={4} dir="rtl" lang="ar" className="field resize-none" value={f.description_ar} onChange={e => set('description_ar', e.target.value)} />}
          {descLang === 'en' && <textarea rows={4} dir="ltr" lang="en" className="field resize-none" value={f.description_en} onChange={e => set('description_en', e.target.value)} />}
          <p className="mt-1 text-[11px] leading-5 text-2">{t('descTranslateHint')}</p>
        </div>

        {/* how to use: steps in three languages + coats, drying time, coverage, a video */}
        <details className="rounded-2xl border border-[var(--border)] p-3" open={!!(f.usage || f.coats || f.dry_hours || f.coverage || f.video_url)}>
          <summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 font-extrabold"><BookOpen className="size-5 text-[var(--primary)]" />{t('usageGuide')}<span className="ms-auto text-[11px] font-semibold text-2">{t('optional')}</span></summary>
          <div className="mt-3 space-y-3">
            <div className="grid grid-cols-3 items-end gap-2">
              <div>
                <label className="label">{t('coats')}</label>
                <select className="field" value={f.coats} onChange={e => set('coats', e.target.value)}>
                  <option value="">—</option>
                  {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div><label className="label">{t('dryHours')}</label><input className="field" dir="ltr" inputMode="decimal" placeholder="2" value={f.dry_hours} onChange={e => set('dry_hours', e.target.value.replace(/[^\d.]/g, ''))} /></div>
              <div><label className="label">{t('coverage')}</label><input className="field" dir="ltr" maxLength={40} placeholder="10–12 m²/L" value={f.coverage} onChange={e => set('coverage', e.target.value)} /></div>
            </div>
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="label !mb-0">{t('usageSteps')}</label>
                <button type="button" disabled={!!translatingField || !f.usage.trim()} onClick={() => {
                  if ((f.usage_ar || f.usage_en) && !confirm(t('retranslateConfirm'))) return
                  translateField('usage', ['ar', 'en'])
                }} className="flex min-h-9 items-center gap-1.5 rounded-xl px-2.5 text-xs font-extrabold text-[var(--primary)] disabled:opacity-40">
                  {translatingField === 'usage' ? <Spinner className="size-3.5" /> : <Languages className="size-4" />}{translatingField === 'usage' ? t('translating') : t('autoTranslate')}
                </button>
              </div>
              <div className="mb-2 grid grid-cols-3 gap-1 rounded-2xl surface-2 p-1">
                {([['ku', 'کوردی', f.usage], ['ar', 'العربية', f.usage_ar], ['en', 'English', f.usage_en]] as const).map(([k, label, val]) => (
                  <button type="button" key={k} onClick={() => setUsageLang(k)} className={cn('flex min-h-10 items-center justify-center gap-1.5 rounded-xl text-xs font-bold', usageLang === k ? 'surface shadow' : 'text-2')}>
                    {label}{val.trim() ? <span className="size-1.5 rounded-full bg-emerald-500" /> : <span className="size-1.5 rounded-full bg-gray-300 dark:bg-gray-600" />}
                  </button>
                ))}
              </div>
              {usageLang === 'ku' && <textarea rows={5} dir="rtl" className="field resize-none" placeholder={t('usagePlaceholder')} value={f.usage} onChange={e => set('usage', e.target.value)} />}
              {usageLang === 'ar' && <textarea rows={5} dir="rtl" lang="ar" className="field resize-none" value={f.usage_ar} onChange={e => set('usage_ar', e.target.value)} />}
              {usageLang === 'en' && <textarea rows={5} dir="ltr" lang="en" className="field resize-none" value={f.usage_en} onChange={e => set('usage_en', e.target.value)} />}
              <p className="mt-1 text-[11px] leading-5 text-2">{t('usageHint')}</p>
            </div>
            <div><label className="label">{t('videoLink')}</label><input className="field" dir="ltr" type="url" inputMode="url" placeholder="https://youtube.com/…" value={f.video_url} onChange={e => set('video_url', e.target.value)} /></div>
          </div>
        </details>

        <div className="grid grid-cols-2 gap-2">
          {([['in_stock', t('inStock')], ['is_active', t('active')]] as const).map(([k, label]) => (
            <label key={k} className="flex items-center justify-between gap-2 rounded-2xl surface-2 p-3.5 text-sm font-bold">
              {label}
              <input type="checkbox" className="size-5 accent-[#0284d6]" checked={f[k]} onChange={e => set(k, e.target.checked)} />
            </label>
          ))}
        </div>

        <div className="flex gap-2 pt-2">
          {product && <button disabled={!!busy} onClick={remove} className="btn btn-danger">{busy === 'delete' ? <Spinner /> : <Trash2 className="size-5" />}</button>}
          <button disabled={!!busy || !f.name.trim()} onClick={save} className="btn btn-primary flex-1 py-4">{busy === 'save' && <Spinner />}{t('save')}</button>
        </div>
      </div>
    </Sheet>
  )
}
