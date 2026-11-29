import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'

type Pt = { lat: number; lng: number }

const destIcon = L.divIcon({
  className: '',
  html: '<div style="width:34px;height:34px;transform:translate(-50%,-100%);position:relative"><svg viewBox="0 0 24 24" width="34" height="34"><path fill="#e10e19" stroke="#fff" stroke-width="1.5" d="M12 2C7.6 2 4 5.6 4 10c0 5.4 7 11.4 7.3 11.7.4.3 1 .3 1.4 0C13 21.4 20 15.4 20 10c0-4.4-3.6-8-8-8Z"/><circle cx="12" cy="10" r="3.2" fill="#fff"/></svg></div>',
  iconSize: [0, 0]
})
// Sanad warehouse: an orange square badge with a box
const warehouseIcon = L.divIcon({
  className: '',
  html: '<div style="width:40px;height:40px;transform:translate(-50%,-50%);display:grid;place-items:center;background:#f97316;border:3px solid #fff;border-radius:12px;box-shadow:0 4px 14px rgb(249 115 22 / .45)"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9 12 4l9 5v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1Z"/><path d="M8 20v-6h8v6"/></svg></div>',
  iconSize: [0, 0]
})
// the driver: a blue dot with a soft pulse, showing their photo (or a scooter)
const driverIcon = (photo?: string | null) => L.divIcon({
  className: '',
  html: `<div class="driver-dot">${photo ? `<img src="${encodeURI(photo)}" alt="">` : '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="5.5" cy="17.5" r="2.5"/><circle cx="18.5" cy="17.5" r="2.5"/><path d="M8 17.5h7l3-6h-4l-2-4H9"/><path d="M15 11.5 13 7"/></svg>'}</div>`,
  iconSize: [0, 0]
})

/** Live delivery map (OpenStreetMap): the driver's position and where they head — the customer, or the Sanad warehouse to pick up. */
export default function LiveMap({ driver, dest, destKind = 'customer', photo, className }: { driver: Pt | null; dest?: Pt | null; destKind?: 'customer' | 'warehouse'; photo?: string | null; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const dMarker = useRef<L.Marker | null>(null)
  const fitted = useRef(false)

  useEffect(() => {
    if (!box.current || map.current) return
    const start = driver ?? dest ?? { lat: 36.19, lng: 44.01 }
    const m = L.map(box.current, { zoomControl: true, attributionControl: true, tap: false } as L.MapOptions).setView([start.lat, start.lng], 14)
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
    if (dest) L.marker([dest.lat, dest.lng], { icon: destKind === 'warehouse' ? warehouseIcon : destIcon, keyboard: false }).addTo(m)
    map.current = m
    setTimeout(() => m.invalidateSize(), 250)
    return () => { m.remove(); map.current = null; dMarker.current = null; fitted.current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const m = map.current
    if (!m || !driver) return
    const ll: L.LatLngTuple = [driver.lat, driver.lng]
    if (!dMarker.current) dMarker.current = L.marker(ll, { icon: driverIcon(photo), keyboard: false, zIndexOffset: 1000 }).addTo(m)
    else dMarker.current.setLatLng(ll)
    if (!fitted.current) {
      fitted.current = true
      if (dest) m.fitBounds(L.latLngBounds([ll, [dest.lat, dest.lng]]), { padding: [48, 48], maxZoom: 16 })
      else m.setView(ll, 15)
    } else if (!m.getBounds().pad(-0.15).contains(ll)) m.panTo(ll)
  }, [driver?.lat, driver?.lng, photo]) // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className={className} style={{ zIndex: 0 }} />
}
