// Sanad Order — machine translation for product texts (staff only)
//   POST { text, from?: "ckb" | "ar" | "en" | "auto", to: ["ar", "en"] }  → { ar?: string, en?: string, provider }
//   GET  ?probe=1  → which translation service answers from here (fixed sample text, nothing stored)
// Tries Google's public translate endpoint first, then MyMemory. Nothing is stored here: the admin
// form fills the fields and the admin can correct them before saving.
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
}
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

async function google(text: string, from: string, to: string) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${from}&tl=${to}&dt=t&q=${encodeURIComponent(text)}`
  const r = await fetch(url, { signal: AbortSignal.timeout(10000) })
  if (!r.ok) throw new Error(`google ${r.status}`)
  const d = await r.json()
  const out = (d?.[0] ?? []).map((p: unknown[]) => p?.[0] ?? '').join('')
  if (!out) throw new Error('google empty')
  return out as string
}
async function mymemory(text: string, from: string, to: string) {
  // MyMemory has a 500-character limit per request: translate paragraph by paragraph
  const parts = text.split(/(\n+)/)
  const out: string[] = []
  for (const p of parts) {
    if (!p.trim() || /^\n+$/.test(p)) { out.push(p); continue }
    const src = from === 'auto' ? 'ckb' : from
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(p.slice(0, 490))}&langpair=${src}|${to}`, { signal: AbortSignal.timeout(10000) })
    const d = await r.json()
    const t = d?.responseData?.translatedText
    if (!t || d?.responseStatus !== 200) throw new Error('mymemory ' + (d?.responseDetails ?? r.status))
    out.push(t)
  }
  return out.join('')
}
async function translate(text: string, from: string, to: string) {
  try { return { text: await google(text, from, to), provider: 'google' } } catch (e1) {
    try { return { text: await mymemory(text, from, to), provider: 'mymemory' } } catch (e2) {
      throw new Error(`${(e1 as Error).message}; ${(e2 as Error).message}`)
    }
  }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    if (req.method === 'GET') {
      if (new URL(req.url).searchParams.get('probe') !== '1') return json({ ok: true })
      const sample = 'بۆیەی ناوەوە بە کوالیتی بەرز'
      const res: Record<string, string> = {}
      for (const [name, fn] of [['google', google], ['mymemory', mymemory]] as const) {
        try { res[name] = await fn(sample, 'ckb', 'en') } catch (e) { res[name] = 'ERROR ' + (e as Error).message }
      }
      return json(res)
    }
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: u, error: ue } = await admin.auth.getUser(jwt)
    if (ue || !u.user) return json({ error: 'unauthorized' }, 401)
    const { data: me } = await admin.from('profiles').select('role, blocked_at').eq('id', u.user.id).single()
    if (!['admin', 'operator'].includes(me?.role ?? '') || me?.blocked_at) return json({ error: 'forbidden' }, 403)

    const body = await req.json()
    const text = String(body.text ?? '').slice(0, 4000)
    const from = ['ckb', 'ar', 'en', 'auto'].includes(body.from) ? body.from : 'auto'
    const to: string[] = (Array.isArray(body.to) ? body.to : ['ar', 'en']).filter((l: string) => ['ar', 'en', 'ckb'].includes(l))
    if (!text.trim()) return json({ error: 'empty' }, 400)
    const out: Record<string, string> = {}
    let provider = ''
    for (const l of to) { const r = await translate(text, from, l); out[l] = r.text; provider = r.provider }
    return json({ ...out, provider })
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
