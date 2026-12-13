import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import type { Address, Category, DeliveryZone, HomeBanner, PaymentMethod, Product, Subcategory } from './types'

// ---- stale-while-revalidate cache ----
// The catalog (brands, products, banners, fees…) is kept in memory and in localStorage, so the app shows the
// last known data instantly on every open, then refreshes it from the server in the background.
const MEM = new Map<string, unknown>()
const LS = 'so.cache.v1.'
function readCache<T>(key: string): T | null {
  if (MEM.has(key)) return MEM.get(key) as T
  try { const v = localStorage.getItem(LS + key); if (v) { const d = JSON.parse(v) as T; MEM.set(key, d); return d } } catch { /* private mode / bad json */ }
  return null
}
function writeCache(key: string, v: unknown) {
  MEM.set(key, v)
  try { localStorage.setItem(LS + key, JSON.stringify(v)) } catch { /* quota: memory cache still works */ }
}
/** in-flight requests shared by every component asking for the same key at the same time */
const INFLIGHT = new Map<string, Promise<unknown>>()

function useCached<T>(key: string | null, fetcher: () => Promise<T>) {
  const [data, setData] = useState<T | null>(() => (key ? readCache<T>(key) : null))
  const [error, setError] = useState<string | null>(null)
  const f = useRef(fetcher); f.current = fetcher
  const load = useCallback(async () => {
    if (!key) return
    setError(null)
    let p = INFLIGHT.get(key) as Promise<T> | undefined
    if (!p) { p = f.current(); INFLIGHT.set(key, p); p.finally(() => INFLIGHT.delete(key)).catch(() => {}) }
    try { const d = await p; writeCache(key, d); setData(d) }
    catch (e) { if (!readCache(key)) setError((e as Error).message) }
  }, [key])
  useEffect(() => { setData(key ? readCache<T>(key) : null); load() }, [key, load])
  return { data, error, load }
}
const must = <T,>(r: { data: unknown; error: { message: string } | null }) => { if (r.error) throw new Error(r.error.message); return r.data as T }

export function useCategories() {
  const { data, error, load } = useCached('categories', async () => must<Category[]>(await supabase.from('categories').select('*').order('sort_order')))
  return { categories: data, error, reload: load }
}

export function useProducts(categoryId?: string | null, opts: { includeHidden?: boolean } = {}) {
  const key = `products.${categoryId || 'all'}.${opts.includeHidden ? 'all' : 'active'}`
  const { data, error, load } = useCached(key, async () => {
    let q = supabase.from('products').select('*').order('sort_order').order('created_at', { ascending: false })
    if (categoryId) q = q.eq('category_id', categoryId)
    if (!opts.includeHidden) q = q.eq('is_active', true)
    return must<Product[]>(await q)
  })
  return { products: data, error, reload: load }
}

export function useSubcategories(categoryId?: string | null, opts: { includeHidden?: boolean } = {}) {
  const key = `subs.${categoryId || 'all'}.${opts.includeHidden ? 'all' : 'active'}`
  const { data, load } = useCached(key, async () => {
    let q = supabase.from('subcategories').select('*').order('sort_order').order('created_at')
    if (categoryId) q = q.eq('category_id', categoryId)
    if (!opts.includeHidden) q = q.eq('is_active', true)
    return must<Subcategory[]>(await q) ?? []
  })
  return { subcategories: data, reload: load }
}

/** Best sellers (ranked by quantity sold, server side). */
export function usePopularProducts(limit = 10) {
  const { data, load } = useCached(`popular.${limit}`, async () => must<Product[]>(await supabase.rpc('popular_products', { p_limit: limit })) ?? [])
  return { popular: data, reload: load }
}

/** Home-page ad banners (2 slots). Admins also get hidden / empty slots. */
export function useBanners(all = false) {
  const { data, load } = useCached(`banners.${all ? 'all' : 'live'}`, async () => {
    let q = supabase.from('home_banners').select('*').order('slot')
    if (!all) q = q.eq('is_active', true).not('image_url', 'is', null)
    return must<HomeBanner[]>(await q) ?? []
  })
  return { banners: data, reload: load }
}

/** Payment methods (cash, FIB, Super Qi, FastPay…) with their logos and availability. */
export function usePaymentMethods() {
  const { data, load } = useCached('payments', async () => must<PaymentMethod[]>(await supabase.from('payment_methods').select('*').order('sort_order')) ?? [])
  return { methods: data, reload: load }
}

/** The member's saved delivery locations (default first). */
export function useAddresses(userId?: string | null) {
  const { data, load } = useCached(userId ? `addr.${userId}` : null, async () =>
    must<Address[]>(await supabase.from('user_addresses').select('*').eq('user_id', userId!).order('is_default', { ascending: false }).order('created_at', { ascending: false })) ?? [])
  return { addresses: userId ? data : ([] as Address[]), reload: load }
}

type Zones = { zones: DeliveryZone[]; places: Record<string, string> }
/** Delivery zones (fee per zone) and which zone each city belongs to. Admin → Delivery fees edits them. */
export function useDeliveryZones() {
  const { data, load } = useCached<Zones>('zones', async () => {
    const [z, p] = await Promise.all([
      supabase.from('delivery_zones').select('*').order('sort_order'),
      supabase.from('delivery_places').select('city, zone')
    ])
    return { zones: must<DeliveryZone[]>(z) ?? [], places: Object.fromEntries((must<{ city: string; zone: string }[]>(p) ?? []).map(r => [r.city.toLowerCase(), r.zone])) }
  })
  /** the zone and fee for a city — the same rule the server uses (unknown city → "rest of Iraq") */
  const quote = (city?: string | null) => {
    if (!data) return null
    const code = (city && data.places[city.trim().toLowerCase()]) || 'iraq'
    return data.zones.find(z => z.code === code) ?? null
  }
  return { zones: data?.zones ?? null, places: data?.places ?? null, quote, reload: load }
}

export const mapsLink = (lat: number, lng: number) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
