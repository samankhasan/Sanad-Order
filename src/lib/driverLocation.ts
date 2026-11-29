import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'

export type ShareState = 'idle' | 'on' | 'denied' | 'unsupported'

/** While `active` (the driver has an order on the way): follow the phone's GPS and send it to Sanad
 *  at most every 8 s (or sooner after moving 40 m). Also keeps the screen awake where the browser allows it. */
export function useShareLocation(active: boolean) {
  const [state, setState] = useState<ShareState>('idle')
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null)
  const last = useRef<{ t: number; lat: number; lng: number } | null>(null)

  useEffect(() => {
    if (!active) { setState('idle'); return }
    if (!('geolocation' in navigator)) { setState('unsupported'); return }
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const wake = () => { nav.wakeLock?.request('screen').then(l => { lock = l }).catch(() => {}) }
    wake()
    const onVis = () => { if (document.visibilityState === 'visible') wake() }
    document.addEventListener('visibilitychange', onVis)

    const id = navigator.geolocation.watchPosition(p => {
      const { latitude: lat, longitude: lng, accuracy, heading, speed } = p.coords
      setState('on'); setPos({ lat, lng })
      const now = Date.now(), l = last.current
      const moved = l ? Math.hypot((lat - l.lat) * 111_000, (lng - l.lng) * 111_000 * Math.cos(lat * Math.PI / 180)) : Infinity
      if (l && now - l.t < 8000 && moved < 40) return
      last.current = { t: now, lat, lng }
      supabase.rpc('driver_ping', { p_lat: lat, p_lng: lng, p_accuracy: accuracy, p_heading: heading, p_speed: speed }).then(() => {})
    }, e => { setState(e.code === e.PERMISSION_DENIED ? 'denied' : 'idle') }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 })

    return () => {
      navigator.geolocation.clearWatch(id)
      document.removeEventListener('visibilitychange', onVis)
      lock?.release().catch(() => {})
    }
  }, [active])

  return { state, pos }
}

/** distance in km between two points (straight line) */
export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}
