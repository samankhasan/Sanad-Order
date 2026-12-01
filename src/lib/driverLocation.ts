import { useEffect, useRef, useState } from 'react'
import { Capacitor, registerPlugin } from '@capacitor/core'
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation'
import { supabase } from './supabase'
import type { Lang } from './i18n'

export type ShareState = 'idle' | 'on' | 'denied' | 'unsupported'

// Android app: a foreground service (with a visible "sharing your location" notification) keeps sending the
// driver's position while the app is in the background or the screen is off — only during an active delivery.
const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation')
const NOTE: Record<Lang, { title: string; message: string }> = {
  ku: { title: 'Sanad Order · گەیاندن', message: 'شوێنەکەت بۆ کڕیار و ساناد دەنێردرێت تا داواکارییەکە دەگەیەنیت.' },
  ar: { title: 'Sanad Order · التوصيل', message: 'يُرسل موقعك للزبون ولسند حتى توصيل الطلب.' },
  en: { title: 'Sanad Order · Delivery', message: 'Your location is shared with the customer and Sanad until the order is delivered.' }
}

/** While `active` (the driver has an accepted delivery): follow the phone's GPS and send it to Sanad
 *  at most every 8 s (or sooner after moving 40 m).
 *  · Android app: keeps working with the app in the background or the screen off (foreground service).
 *  · Web / iPhone: only while the app is open; keeps the screen awake where the browser allows it. */
export function useShareLocation(active: boolean, lang: Lang = 'ku') {
  const [state, setState] = useState<ShareState>('idle')
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null)
  const last = useRef<{ t: number; lat: number; lng: number } | null>(null)

  useEffect(() => {
    if (!active) { setState('idle'); return }

    const send = (lat: number, lng: number, accuracy?: number | null, heading?: number | null, speed?: number | null) => {
      setState('on'); setPos({ lat, lng })
      const now = Date.now(), l = last.current
      const moved = l ? Math.hypot((lat - l.lat) * 111_000, (lng - l.lng) * 111_000 * Math.cos(lat * Math.PI / 180)) : Infinity
      if (l && now - l.t < 8000 && moved < 40) return
      last.current = { t: now, lat, lng }
      supabase.rpc('driver_ping', { p_lat: lat, p_lng: lng, p_accuracy: accuracy ?? null, p_heading: heading ?? null, p_speed: speed ?? null }).then(() => {})
    }

    if (Capacitor.getPlatform() === 'android') {
      let watcher: string | null = null, stopped = false
      BackgroundGeolocation.addWatcher(
        { backgroundTitle: NOTE[lang].title, backgroundMessage: NOTE[lang].message, requestPermissions: true, stale: false, distanceFilter: 20 },
        (loc, err) => {
          if (err) { setState(err.code === 'NOT_AUTHORIZED' ? 'denied' : 'idle'); return }
          if (loc) send(loc.latitude, loc.longitude, loc.accuracy, loc.bearing, loc.speed)
        }
      ).then(id => { if (stopped) BackgroundGeolocation.removeWatcher({ id }).catch(() => {}); else watcher = id })
        .catch(() => setState('unsupported'))
      return () => { stopped = true; if (watcher) BackgroundGeolocation.removeWatcher({ id: watcher }).catch(() => {}) }
    }

    if (!('geolocation' in navigator)) { setState('unsupported'); return }
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const wake = () => { nav.wakeLock?.request('screen').then(l => { lock = l }).catch(() => {}) }
    wake()
    const onVis = () => { if (document.visibilityState === 'visible') wake() }
    document.addEventListener('visibilitychange', onVis)

    const id = navigator.geolocation.watchPosition(p => {
      const { latitude, longitude, accuracy, heading, speed } = p.coords
      send(latitude, longitude, accuracy, heading, speed)
    }, e => { setState(e.code === e.PERMISSION_DENIED ? 'denied' : 'idle') }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 })

    return () => {
      navigator.geolocation.clearWatch(id)
      document.removeEventListener('visibilitychange', onVis)
      lock?.release().catch(() => {})
    }
  }, [active, lang])

  return { state, pos }
}

/** distance in km between two points (straight line) */
export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(x))
}
