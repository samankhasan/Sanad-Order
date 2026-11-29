// Alert sounds that actually play on phones.
// iPhone Safari and Android WebViews block sound until the person has touched the page once; after that a
// Web Audio context that was resumed during a touch can play at any moment (an <audio> element often can't).
// So: on the first touch we resume one AudioContext and decode both sounds; later alerts play through it.

export type SoundKind = 'notify' | 'delivery'

type Ctx = AudioContext
let ctx: Ctx | null = null
const buffers: Partial<Record<SoundKind, AudioBuffer>> = {}
const loading: Partial<Record<SoundKind, Promise<void>>> = {}
const listeners = new Set<() => void>()

const url = (k: SoundKind) => `${import.meta.env.BASE_URL}sounds/${k}.mp3`

function getCtx(): Ctx | null {
  if (ctx) return ctx
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AC) return null
  ctx = new AC()
  ctx.onstatechange = () => listeners.forEach(f => f())
  return ctx
}

function load(k: SoundKind) {
  const c = getCtx()
  if (!c || buffers[k]) return Promise.resolve()
  return (loading[k] ??= fetch(url(k)).then(r => r.arrayBuffer())
    .then(b => new Promise<AudioBuffer>((ok, bad) => c.decodeAudioData(b, ok, bad)))
    .then(buf => { buffers[k] = buf })
    .catch(() => { delete loading[k] }))
}

/** true once sound can play without a touch */
export const soundReady = () => ctx?.state === 'running'

/** Call from a touch/click: wakes the audio engine (a silent blip) and preloads the sounds. */
export async function unlockSound() {
  const c = getCtx()
  if (!c) return false
  try {
    if (c.state !== 'running') await c.resume()
    const src = c.createBufferSource()
    src.buffer = c.createBuffer(1, 1, 22050)
    src.connect(c.destination); src.start(0)
  } catch { /* ignore */ }
  await Promise.all([load('notify'), load('delivery')])
  listeners.forEach(f => f())
  return c.state === 'running'
}

/** Play an alert (falls back to an <audio> element when Web Audio is not available). */
export async function playSound(kind: SoundKind = 'notify') {
  const c = getCtx()
  if (c && c.state === 'running') {
    await load(kind)
    const buf = buffers[kind]
    if (buf) {
      const src = c.createBufferSource()
      src.buffer = buf
      const gain = c.createGain(); gain.gain.value = 1
      src.connect(gain).connect(c.destination)
      src.start(0)
      return true
    }
  }
  try { const a = new Audio(url(kind)); await a.play(); return true } catch { return false }
}

/** re-render hook helper: notified when the audio engine is unlocked / suspended */
export function onSoundState(f: () => void) { listeners.add(f); return () => { listeners.delete(f) } }

// unlock on the first touch anywhere in the app
if (typeof window !== 'undefined') {
  const first = () => { unlockSound(); window.removeEventListener('pointerdown', first, true); window.removeEventListener('keydown', first, true) }
  window.addEventListener('pointerdown', first, true)
  window.addEventListener('keydown', first, true)
  // phones suspend audio when the app goes to the background; wake it on the next touch
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && ctx && ctx.state !== 'running') {
      const again = () => { unlockSound(); window.removeEventListener('pointerdown', again, true) }
      window.addEventListener('pointerdown', again, true)
      ctx.resume().catch(() => {})
    }
  })
}
