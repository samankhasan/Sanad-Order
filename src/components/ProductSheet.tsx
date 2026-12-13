import { useEffect, useState } from 'react'
import { BookOpen, Clock, Droplets, ImageOff, Layers, MessageCircleQuestion, PlayCircle, ShoppingBag, Store } from 'lucide-react'
import { Stars } from './Stars'
import ProductReviews from './ProductReviews'
import StockAlertButton from './StockAlertButton'
import { Sheet, QtyStepper } from './ui'
import { usePrefs } from '../context/PrefsContext'
import { useCart } from '../context/CartContext'
import { usePricing } from '../context/PricingContext'
import { useAuth } from '../context/AuthContext'
import { Link } from 'react-router-dom'
import { useToast } from '../context/ToastContext'
import { money } from '../lib/format'
import type { Product } from '../lib/types'
import { haptic } from '../lib/native'

export default function ProductSheet({ product, accent, onClose, focusRating }: { product: Product | null; accent?: string; onClose: () => void; focusRating?: boolean }) {
  const { t, lang } = usePrefs()
  const cart = useCart()
  const toast = useToast()
  const [qty, setQty] = useState(1)
  const { isWholesale, priceOf } = usePricing()
  const { session, isStaff, isDriver } = useAuth()
  useEffect(() => { setQty(1) }, [product?.id])
  if (!product) return null
  return (
    <Sheet open={!!product} onClose={onClose}>
      <div className="bg-white">
        {product.image_url
          ? <img src={product.image_url} alt={product.name} className="mx-auto aspect-square max-h-[min(20rem,34dvh)] w-full object-contain p-6" />
          : <div className="grid h-[min(16rem,28dvh)] place-items-center text-gray-300"><ImageOff className="size-14" /></div>}
      </div>
      <div className="space-y-4 p-5">
        <div>
          <h2 className="text-2xl font-extrabold leading-tight">{product.name}</h2>
          {!!product.rating_count && (
            <a href="#reviews" onClick={e => { e.preventDefault(); document.getElementById('reviews')?.scrollIntoView({ behavior: 'smooth' }) }} className="mt-1.5 inline-flex items-center gap-2 text-sm">
              <Stars value={Number(product.rating_avg)} size="size-4" />
              <b dir="ltr">{Number(product.rating_avg).toFixed(1)}</b>
              <span className="text-2">({product.rating_count} {t('ratings')})</span>
            </a>
          )}
          {Number(product.price) > 0 && isWholesale ? (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400" dir="ltr">{money(priceOf(product), lang)}</p>
              {priceOf(product) < Number(product.price) && <p className="text-sm font-semibold text-2 line-through" dir="ltr">{money(product.price, lang)}</p>}
              <span className="chip bg-emerald-50 text-xs font-extrabold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"><Store className="size-3.5" />{t('wsShopPrice')}</span>
            </div>
          ) : (
            <p className="mt-2 text-2xl font-black" style={{ color: accent }} dir="ltr">
              {Number(product.price) > 0 ? money(product.price, lang) : t('priceOnRequest')}
            </p>
          )}
          {session && !isWholesale && !isStaff && !isDriver && Number(product.price) > 0 && (
            <Link to="/account/wholesale" onClick={onClose} className="mt-1.5 inline-flex min-h-9 items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400">
              <Store className="size-3.5" />{t('wsAskLink')}
            </Link>
          )}
        </div>
        <div className="grid grid-cols-3 gap-2 text-center">
          {[
            [t('size'), product.size || '—'],
            [t('unit'), t(`unit_${product.unit}` as never) || product.unit],
            [t('sku'), product.sku || '—']
          ].map(([k, v]) => (
            <div key={k} className="rounded-2xl surface-2 p-3">
              <p className="text-[11px] font-semibold text-2">{k}</p>
              <p className="mt-0.5 truncate text-sm font-bold">{v}</p>
            </div>
          ))}
        </div>
        {/* description in the chosen language (Kurdish when no translation exists) */}
        {(() => {
          const d = (lang === 'ar' ? product.description_ar : lang === 'en' ? product.description_en : null) || product.description
          return d && <p dir="auto" className="whitespace-pre-line text-sm leading-relaxed text-2">{d}</p>
        })()}
        {/* how to use: coats, drying time, coverage, steps and a video */}
        {(() => {
          const u = (lang === 'ar' ? product.usage_ar : lang === 'en' ? product.usage_en : null) || product.usage
          const facts = [
            product.coats ? { icon: Layers, label: t('coats'), value: String(product.coats) } : null,
            product.dry_hours != null ? { icon: Clock, label: t('dryTime'), value: `${Number(product.dry_hours)} ${t('hoursShort')}` } : null,
            product.coverage ? { icon: Droplets, label: t('coverage'), value: product.coverage } : null
          ].filter(Boolean) as { icon: typeof Layers; label: string; value: string }[]
          if (!u && !facts.length && !product.video_url) return null
          return (
            <section className="space-y-3 rounded-3xl border border-[var(--border)] p-4">
              <h3 className="flex items-center gap-2 font-extrabold"><BookOpen className="size-5" style={{ color: accent }} />{t('howToUse')}</h3>
              {!!facts.length && (
                <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${facts.length}, minmax(0, 1fr))` }}>
                  {facts.map(x => (
                    <div key={x.label} className="rounded-2xl surface-2 p-2.5 text-center">
                      <x.icon className="mx-auto size-4 text-2" />
                      <p className="mt-1 text-[11px] font-semibold text-2">{x.label}</p>
                      <p className="truncate text-sm font-extrabold" dir="auto">{x.value}</p>
                    </div>
                  ))}
                </div>
              )}
              {u && <p dir="auto" className="whitespace-pre-line text-sm leading-7">{u}</p>}
              {product.video_url && (
                <a href={product.video_url} target="_blank" rel="noreferrer" className="btn min-h-12 w-full bg-rose-600 text-sm text-white">
                  <PlayCircle className="size-5" />{t('watchVideo')}
                </a>
              )}
            </section>
          )
        })()}
        {product.in_stock ? (
        <div className="flex flex-col items-stretch gap-3 pt-2 xs:flex-row xs:items-center">
          <div className="flex justify-center"><QtyStepper value={qty} onChange={setQty} min={1} /></div>
          <button
            disabled={!product.in_stock}
            className="btn min-h-14 min-w-0 flex-1 px-3 text-white"
            style={{ background: accent || '#0b1220' }}
            onClick={() => { haptic('success'); cart.add(product, qty); toast(t('added')); onClose() }}
          >
            <ShoppingBag className="size-5 shrink-0" />
            <span className="truncate">{product.in_stock ? t('addToCart') : t('outOfStock')}</span>
          </button>
        </div>
        ) : <div className="pt-2"><StockAlertButton productId={product.id} /></div>}
        {session && !isStaff && !isDriver && (
          <Link to={`/support?p=${product.id}`} onClick={onClose} className="flex items-center gap-3 rounded-3xl surface-2 p-3.5 active:opacity-80">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl text-white" style={{ background: accent || '#0b1220' }}><MessageCircleQuestion className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-extrabold">{t('askExpert')}</span>
              <span className="block text-xs text-2">{t('askExpertShort')}</span>
            </span>
          </Link>
        )}
        <ProductReviews productId={product.id} focus={focusRating} />
      </div>
    </Sheet>
  )
}
