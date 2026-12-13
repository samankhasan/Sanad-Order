import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Product } from '../lib/types'
import { usePricing } from './PricingContext'
import { useAuth } from './AuthContext'
import { supabase } from '../lib/supabase'

export interface CartLine {
  product: Product
  quantity: number
}

interface Cart {
  lines: CartLine[]
  count: number
  /** what the member pays (shop prices for wholesale members) */
  total: number
  /** the same lines at normal (retail) prices */
  retailTotal: number
  /** wholesale member below the minimum order → pays retail prices */
  belowMin: boolean
  qtyOf: (id: string) => number
  add: (p: Product, qty?: number) => void
  setQty: (id: string, qty: number) => void
  remove: (id: string) => void
  clear: () => void
}

const Ctx = createContext<Cart | null>(null)
const KEY = 'so.cart.v1'
const SYNC_KEY = 'so.cart.synced.v1'

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(() => {
    try { return JSON.parse(localStorage.getItem(KEY) || '[]') } catch { return [] }
  })

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(lines)) } catch { /* ignore */ }
  }, [lines])

  const { isWholesale, priceOf, settings } = usePricing()

  // keep a copy of a signed-in customer's cart on the server, so an hourly job can remind them once
  // if it sits untouched for a day (an order or an empty cart removes it)
  const { session, profile } = useAuth()
  const uid = session?.user.id
  const isCustomer = !profile || profile.role === 'customer'
  const sig = lines.map(l => `${l.product.id}:${l.quantity}`).join(',')
  useEffect(() => {
    if (!uid || !isCustomer) return
    // only real changes count: opening the app must not restart the 24 h clock
    const mark = `${uid}|${sig}`
    try { if (localStorage.getItem(SYNC_KEY) === mark) return } catch { /* ignore */ }
    const t = setTimeout(() => {
      const q = sig
        ? supabase.from('cart_snapshots').upsert({
            user_id: uid,
            items: lines.map(l => ({ product_id: l.product.id, quantity: l.quantity })),
            items_count: lines.reduce((s, l) => s + l.quantity, 0),
            updated_at: new Date().toISOString()
          })
        : supabase.from('cart_snapshots').delete().eq('user_id', uid)
      q.then(({ error }) => { if (!error) try { localStorage.setItem(SYNC_KEY, mark) } catch { /* ignore */ } }, () => { /* offline: retried next time */ })
    }, 3000)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, isCustomer, sig])

  const value = useMemo<Cart>(() => {
    const retailTotal = lines.reduce((s, l) => s + l.quantity * Number(l.product.price), 0)
    const shopTotal = lines.reduce((s, l) => s + l.quantity * priceOf(l.product), 0)
    const belowMin = isWholesale && shopTotal < settings.wholesale_min_order
    return {
    lines,
    count: lines.reduce((s, l) => s + l.quantity, 0),
    total: belowMin ? retailTotal : shopTotal,
    retailTotal,
    belowMin,
    qtyOf: id => lines.find(l => l.product.id === id)?.quantity ?? 0,
    add: (p, qty = 1) => setLines(ls => {
      const i = ls.findIndex(l => l.product.id === p.id)
      if (i === -1) return [...ls, { product: p, quantity: qty }]
      const copy = [...ls]
      copy[i] = { product: p, quantity: copy[i].quantity + qty }
      return copy
    }),
    setQty: (id, qty) => setLines(ls => qty <= 0
      ? ls.filter(l => l.product.id !== id)
      : ls.map(l => (l.product.id === id ? { ...l, quantity: qty } : l))),
    remove: id => setLines(ls => ls.filter(l => l.product.id !== id)),
    clear: () => setLines([])
  }
  }, [lines, isWholesale, priceOf, settings])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useCart() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useCart outside provider')
  return c
}
