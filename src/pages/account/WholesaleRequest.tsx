import { Navigate } from 'react-router-dom'
import { BadgeCheck, Store } from 'lucide-react'
import { usePrefs } from '../../context/PrefsContext'
import { useAuth } from '../../context/AuthContext'
import { usePricing } from '../../context/PricingContext'
import { PageHeader, Skeleton } from '../../components/ui'
import { money } from '../../lib/format'

/** Account → "Shop account": only for members an admin made shop owners (they see and order at shop prices).
 *  Nobody can ask for it in the app; everyone else is sent back to the account page. */
export default function WholesaleRequest() {
  const { t, lang } = usePrefs()
  const { profile } = useAuth()
  const { isWholesale, settings } = usePricing()
  if (!profile) return <><PageHeader back title={t('wsShopAccount')} /><div className="page-narrow px-g"><Skeleton className="h-48 rounded-3xl" /></div></>
  if (!isWholesale) return <Navigate to="/account" replace />

  return (
    <div>
      <PageHeader back title={t('wsShopAccount')} />
      <div className="page-narrow px-g space-y-4 pb-10">
        <section className="card overflow-hidden">
          <div className="flex items-center gap-3 bg-gradient-to-br from-emerald-600 to-teal-700 p-5 text-white">
            <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/15"><Store className="size-7" /></span>
            <div className="min-w-0">
              <p className="text-lg font-black leading-tight">{profile.shop_name || t('wsShop')}</p>
              <p className="mt-1 text-sm leading-6 text-white/85">{t('wsActive')}</p>
            </div>
          </div>
          <ul className="space-y-2 p-4 text-sm leading-6">
            <li className="flex gap-2"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />{t('wsPerk1')}</li>
            <li className="flex gap-2"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" />{t('wsPerk3')}</li>
            {settings.wholesale_min_order > 0 && (
              <li className="flex gap-2"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" /><span>{t('wsMinOrder')}: <b dir="ltr">{money(settings.wholesale_min_order, lang)}</b></span></li>
            )}
          </ul>
        </section>
      </div>
    </div>
  )
}
