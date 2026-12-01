import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from './AuthContext'
import type { Product } from '../lib/types'

export interface ShopSettings { wholesale_discount_pct: number; wholesale_min_order: number }

interface Pricing {
  /** this member buys at shop (wholesale) prices */
  isWholesale: boolean
  settings: ShopSettings
  /** the price this member pays for one unit (the shop price for wholesale members) */
  priceOf: (p: Pick<Product, 'id' | 'price'>) => number
  /** shop price of a product as the server computes it: its own wholesale price, else the normal price */
  wholesaleOf: (p: Pick<Product, 'id' | 'price'>) => number
  reload: () => void
}

const DEFAULTS: ShopSettings = { wholesale_discount_pct: 0, wholesale_min_order: 0 }
const Ctx = createContext<Pricing | null>(null)

/** Wholesale (shop-owner) prices: members an admin marked as "wholesale" see and pay the shop price.
 *  The server (place_order) charges the same prices, so this is only for showing them. */
export function PricingProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const isWholesale = profile?.price_tier === 'wholesale' && !profile?.blocked_at
  const [settings, setSettings] = useState<ShopSettings>(DEFAULTS)
  const [prices, setPrices] = useState<Record<string, number>>({})
  const [tick, setTick] = useState(0)

  useEffect(() => {
    if (!isWholesale) { setPrices({}); return }
    let live = true
    supabase.from('shop_settings').select('wholesale_discount_pct, wholesale_min_order').eq('id', 1).maybeSingle()
      .then(({ data }) => { if (live && data) setSettings({ wholesale_discount_pct: Number(data.wholesale_discount_pct), wholesale_min_order: Number(data.wholesale_min_order) }) })
    supabase.from('product_wholesale').select('product_id, price').limit(5000)
      .then(({ data }) => { if (live && data) setPrices(Object.fromEntries(data.map(r => [r.product_id as string, Number(r.price)]))) })
    return () => { live = false }
  }, [isWholesale, tick])

  const wholesaleOf = useCallback((p: Pick<Product, 'id' | 'price'>) =>
    prices[p.id] ?? Math.round(Number(p.price) * (1 - settings.wholesale_discount_pct / 100)), [prices, settings])

  const value = useMemo<Pricing>(() => ({
    isWholesale,
    settings,
    wholesaleOf,
    priceOf: p => isWholesale ? wholesaleOf(p) : Number(p.price),
    reload: () => setTick(x => x + 1)
  }), [isWholesale, settings, wholesaleOf])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function usePricing() {
  const c = useContext(Ctx)
  if (!c) throw new Error('usePricing outside provider')
  return c
}
