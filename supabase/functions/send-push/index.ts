// Sanad Order — push notifications via Firebase Cloud Messaging (HTTP v1)
//
// Required secret (Supabase → Edge Functions → Secrets):
//   FIREBASE_SERVICE_ACCOUNT = full JSON of a Firebase service-account key
//
// Actions (POST JSON, with the user's Authorization header):
//   { action: "broadcast", title, body, image_url?, link?, target_user? }   admin only
//   { action: "order_status", order_id }                                     staff (admin/operator) or the order's driver → notifies the customer
//   { action: "new_order", order_id }                                        order owner → notifies all staff
//   { action: "support_message", message_id }                                message author → notifies all staff
//   { action: "support_reply", message_id }                                  staff → notifies the member
//   { action: "driver_accepted", order_id }                                  the order's driver → staff + customer ("driver X is coming")
//   { action: "driver_released", order_id }                                  driver/staff → staff + all drivers (the order is free again)
//   { action: "driver_delivered", order_id }                                 the order's driver → customer (delivered, please rate) + staff (amount)
//   (order_status with status "preparing" or "ready" also alerts every driver on duty: an order waits at the warehouse)
//   { action: "back_in_stock", product_id }                                  staff → push to members who asked to be told (the in-app
//                                                                            notification itself is written by the products trigger)
//   { action: "cart_reminders" }  with header x-cron-token (hourly job)   → members whose cart sat untouched 24 h get one reminder
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const BACK_TEXT: Record<string, { title: string; body: string }> = {
  ku: { title: '✅ هاتەوە: ', body: 'ئەو بەرهەمەی چاوەڕێت دەکرد ئێستا بەردەستە. پێش تەواوبوون داوای بکە!' },
  ar: { title: '✅ عاد إلى المخزون: ', body: 'المنتج الذي كنت تنتظره متوفر الآن. اطلبه قبل نفاده!' },
  en: { title: '✅ Back in stock: ', body: 'The product you were waiting for is available again. Order before it runs out!' }
}
const CART_TEXT: Record<string, (n: number, first: string) => [string, string]> = {
  ku: (n, f) => ['🛒 سەبەتەکەت چاوەڕێتە', `${f ? f + (n > 1 ? ` و ${n - 1} کاڵای تر` : '') : `${n} کاڵا`} لە سەبەتەکەتدان. ئامادەی ناردنی داواکاری؟`],
  ar: (n, f) => ['🛒 سلتك بانتظارك', `${f ? f + (n > 1 ? ` و${n - 1} منتجات أخرى` : '') : `${n} منتجات`} في سلتك. هل أنت جاهز لإرسال الطلب؟`],
  en: (n, f) => ['🛒 Your cart is waiting', `${f ? f + (n > 1 ? ` and ${n - 1} more` : '') : `${n} items`} in your cart. Ready to place the order?`]
}
const REPLY_TEXT: Record<string, string> = { ku: 'وەڵامی نامەکەت درایەوە 💬', ar: 'تم الرد على رسالتك 💬', en: 'We replied to your message 💬' }

const STATUS_TEXT: Record<string, Record<string, string>> = {
  ku: { confirmed: 'داواکارییەکەت پەسەندکرا ✅', preparing: 'داواکارییەکەت ئامادە دەکرێت 📦', ready: 'داواکارییەکەت ئامادەیە و دەدرێت بە گەیەنەر 🛵', on_the_way: 'داواکارییەکەت لە ڕێگادایە 🚚', delivered: 'داواکارییەکەت گەیەندرا 🎉', cancelled: 'داواکارییەکەت هەڵوەشێنرایەوە', pending: 'داواکارییەکەت چاوەڕوانە' },
  ar: { confirmed: 'تم تأكيد طلبك ✅', preparing: 'طلبك قيد التجهيز 📦', ready: 'طلبك جاهز وسيُسلَّم لمندوب التوصيل 🛵', on_the_way: 'طلبك في الطريق 🚚', delivered: 'تم توصيل طلبك 🎉', cancelled: 'تم إلغاء طلبك', pending: 'طلبك قيد الانتظار' },
  en: { confirmed: 'Your order was confirmed ✅', preparing: 'Your order is being prepared 📦', ready: 'Your order is ready and goes to a driver 🛵', on_the_way: 'Your order is on the way 🚚', delivered: 'Your order was delivered 🎉', cancelled: 'Your order was cancelled', pending: 'Your order is pending' }
}

// delivery texts, by the reader's language
const D: Record<string, Record<string, (a: Record<string, string>) => [string, string]>> = {
  ku: {
    newJob: a => [`🛵 داواکاری بۆ گەیاندن #${a.no}`, `${a.city} · ${a.total} — سەردانی کۆگا بکە و لەوێ وەریبگرە`],
    accepted: a => [`🛵 ${a.driver} داواکاری #${a.no}ی وەرگرت`, 'لە کۆگا وەریگرت و بەرەو کڕیار دەچێت.'],
    yourDriver: a => [`Sanad Order #${a.no}`, `🛵 ${a.driver} داواکارییەکەت دەگەیەنێت`],
    released: a => [`↩️ #${a.no} ئازاد کرایەوە`, `${a.driver} داواکارییەکەی بەجێهێشت؛ بۆ گەیەنەرانی تر نێردرایەوە`],
    delivered: a => [`Sanad Order #${a.no}`, 'داواکارییەکەت گەیەندرا 🎉 تکایە هەڵسەنگاندنی گەیاندن بکە ⭐'],
    deliveredStaff: a => [`✅ #${a.no} گەیەندرا`, `${a.driver} · وەرگیرا: ${a.amount}`]
  },
  ar: {
    newJob: a => [`🛵 طلب للتوصيل #${a.no}`, `${a.city} · ${a.total} — توجّه إلى المستودع واستلمه هناك`],
    accepted: a => [`🛵 ${a.driver} استلم الطلب #${a.no}`, 'استلمه من المستودع وهو في طريقه إلى الزبون.'],
    yourDriver: a => [`Sanad Order #${a.no}`, `🛵 ${a.driver} سيوصل طلبك`],
    released: a => [`↩️ #${a.no} متاح مجدداً`, `${a.driver} ترك الطلب؛ أُرسل لبقية المندوبين`],
    delivered: a => [`Sanad Order #${a.no}`, 'تم توصيل طلبك 🎉 قيّم التوصيل من فضلك ⭐'],
    deliveredStaff: a => [`✅ #${a.no} تم التوصيل`, `${a.driver} · المستلم: ${a.amount}`]
  },
  en: {
    newJob: a => [`🛵 Order to deliver #${a.no}`, `${a.city} · ${a.total} — go to the warehouse and accept it there`],
    accepted: a => [`🛵 ${a.driver} picked up #${a.no}`, 'Picked up at the warehouse and heading to the customer.'],
    yourDriver: a => [`Sanad Order #${a.no}`, `🛵 ${a.driver} is delivering your order`],
    released: a => [`↩️ #${a.no} is free again`, `${a.driver} gave the order back; sent to the other drivers`],
    delivered: a => [`Sanad Order #${a.no}`, 'Your order was delivered 🎉 Please rate the delivery ⭐'],
    deliveredStaff: a => [`✅ #${a.no} delivered`, `${a.driver} · collected: ${a.amount}`]
  }
}
const iqd = (n: unknown) => `${Number(n ?? 0).toLocaleString('en-US')} IQD`

// ---------- Google OAuth access token from the service account ----------
let cached: { token: string; exp: number } | null = null
function b64url(data: ArrayBuffer | string) {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)
  let s = ''
  bytes.forEach(b => (s += String.fromCharCode(b)))
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
async function accessToken(sa: { client_email: string; private_key: string }) {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token
  const now = Math.floor(Date.now() / 1000)
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  const claims = b64url(JSON.stringify({
    iss: sa.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600
  }))
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '')
  const der = Uint8Array.from(atob(pem), c => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`))
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${header}.${claims}.${b64url(sig)}` })
  })
  const d = await res.json()
  if (!res.ok) throw new Error('google_oauth: ' + JSON.stringify(d))
  cached = { token: d.access_token, exp: Date.now() + d.expires_in * 1000 }
  return cached.token
}

// channel/sound: drivers' new-order alert uses its own loud channel (res/raw/sanad_delivery.mp3)
type Msg = { title: string; body: string; image_url?: string | null; link?: string | null; notification_id?: string; channel?: string; sound?: string }

async function pushToTokens(admin: ReturnType<typeof createClient>, tokens: string[], m: Msg) {
  const raw = Deno.env.get('FIREBASE_SERVICE_ACCOUNT')
  if (!raw || tokens.length === 0) return { sent: 0, failed: 0, configured: !!raw }
  const sa = JSON.parse(raw)
  const at = await accessToken(sa)
  const url = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`
  let sent = 0, failed = 0
  const dead: string[] = []
  const data: Record<string, string> = { link: m.link ?? '', notification_id: m.notification_id ?? '' }
  // send in parallel batches of 50
  for (let i = 0; i < tokens.length; i += 50) {
    await Promise.all(tokens.slice(i, i + 50).map(async token => {
      const r = await fetch(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${at}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token,
            notification: { title: m.title, body: m.body, ...(m.image_url ? { image: m.image_url } : {}) },
            data,
            android: { priority: 'HIGH', notification: { channel_id: m.channel ?? 'sanad_alerts', sound: m.sound ?? 'sanad_notify', default_vibrate_timings: true, notification_priority: 'PRIORITY_MAX' } },
            apns: { payload: { aps: { sound: 'default' } } },
            webpush: { notification: { icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' } }
          }
        })
      })
      if (r.ok) { sent++; return }
      failed++
      const e = await r.json().catch(() => ({}))
      const code = JSON.stringify(e)
      if (r.status === 404 || code.includes('UNREGISTERED') || code.includes('registration-token-not-registered') || (r.status === 400 && code.includes('INVALID_ARGUMENT'))) dead.push(token)
    }))
  }
  if (dead.length) await admin.from('push_tokens').delete().in('token', dead)
  return { sent, failed, configured: true }
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  // GET = health check: reports only whether Firebase is configured and Google accepts the key (no secrets returned)
  if (req.method === 'GET') {
    const raw = Deno.env.get('FIREBASE_SERVICE_ACCOUNT')
    if (!raw) return json({ configured: false })
    try {
      const sa = JSON.parse(raw)
      await accessToken(sa)
      return json({ configured: true, project_id: sa.project_id, google_auth: 'ok' })
    } catch (e) {
      return json({ configured: true, google_auth: 'failed', reason: String((e as Error).message).slice(0, 200) })
    }
  }
  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    // hourly job: abandoned-cart reminders (authorised by the token kept in the Vault, not by a user)
    const cronToken = req.headers.get('x-cron-token')
    if (cronToken) {
      const { data: ok } = await admin.rpc('cron_token_ok', { p_token: cronToken })
      if (ok !== true) return json({ error: 'unauthorized' }, 401)
      const b = await req.json().catch(() => ({}))
      if (b.action !== 'cart_reminders') return json({ error: 'unknown_action' }, 400)
      const { data: due, error } = await admin.rpc('cart_reminders_due')
      if (error) throw error
      let sent = 0
      for (const r of (due ?? []) as { user_id: string; lang: string; items_count: number; first_product: string | null; image_url: string | null }[]) {
        const l = CART_TEXT[r.lang] ? r.lang : 'ku'
        const [title, text] = CART_TEXT[l](r.items_count, r.first_product ?? '')
        // mark first, so a failure later can never remind the same member twice
        await admin.from('cart_snapshots').update({ reminded_at: new Date().toISOString() }).eq('user_id', r.user_id)
        await admin.from('notifications').insert({ title, body: text, image_url: r.image_url, link: '/cart', target_user: r.user_id })
        const { data: rows } = await admin.from('push_tokens').select('token').eq('user_id', r.user_id)
        sent += (await pushToTokens(admin, (rows ?? []).map(x => x.token), { title, body: text, image_url: r.image_url, link: '/cart' })).sent
      }
      return json({ ok: true, members: due?.length ?? 0, sent })
    }
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: u, error: ue } = await admin.auth.getUser(jwt)
    if (ue || !u.user) return json({ error: 'unauthorized' }, 401)
    const { data: me } = await admin.from('profiles').select('id, role, blocked_at').eq('id', u.user.id).single()
    const isAdmin = me?.role === 'admin' && !me?.blocked_at
    const isStaff = (me?.role === 'admin' || me?.role === 'operator') && !me?.blocked_at
    // everyone who handles orders and messages
    const staffIds = async () => ((await admin.from('profiles').select('id').in('role', ['admin', 'operator']).is('blocked_at', null)).data ?? []).map(a => a.id)
    const body = await req.json()

    // in-app notification + push to these members, each in their own language
    async function tellUsers(ids: string[], kind: string, a: Record<string, string>, link: string, loud = false) {
      if (!ids.length) return 0
      const { data: ps } = await admin.from('profiles').select('id, lang').in('id', ids)
      let sent = 0
      for (const lang of ['ku', 'ar', 'en']) {
        const group = (ps ?? []).filter(p => (D[p.lang] ? p.lang : 'ku') === lang).map(p => p.id)
        if (!group.length) continue
        const [title, text] = D[lang][kind](a)
        await admin.from('notifications').insert(group.map(id => ({ title, body: text, link, target_user: id, created_by: u!.user!.id })))
        const { data: rows } = await admin.from('push_tokens').select('token').in('user_id', group)
        sent += (await pushToTokens(admin, (rows ?? []).map(x => x.token), { title, body: text, link, ...(loud ? { channel: 'sanad_delivery', sound: 'sanad_delivery' } : {}) })).sent
      }
      return sent
    }
    // an order waits for a driver → every driver on duty (except the one who just gave it back), with the loud delivery alert
    // deno-lint-ignore no-explicit-any
    async function tellDrivers(o: any, except?: string) {
      const ids = ((await admin.from('profiles').select('id').eq('role', 'driver').eq('driver_online', true).is('blocked_at', null)).data ?? []).map(d => d.id).filter(id => id !== except)
      const city = o.delivery?.city || o.profiles?.city || ''
      return tellUsers(ids, 'newJob', { no: String(o.order_no), city, total: iqd(o.total) }, '/delivery', true)
    }

    if (body.action === 'broadcast') {
      if (!isAdmin) return json({ error: 'forbidden' }, 403)
      const title = String(body.title ?? '').trim().slice(0, 120)
      const text = String(body.body ?? '').trim().slice(0, 1000)
      if (!title || !text) return json({ error: 'title_and_body_required' }, 400)
      const { data: n, error } = await admin.from('notifications').insert({
        title, body: text, image_url: body.image_url || null, link: body.link || null,
        target_user: body.target_user || null, created_by: me!.id
      }).select().single()
      if (error) throw error
      let q = admin.from('push_tokens').select('token')
      if (body.target_user) q = q.eq('user_id', body.target_user)
      const { data: rows } = await q
      const r = await pushToTokens(admin, (rows ?? []).map(x => x.token), { title, body: text, image_url: n.image_url, link: n.link, notification_id: n.id })
      await admin.from('notifications').update({ push_sent: r.sent, push_failed: r.failed }).eq('id', n.id)
      // activity log: a notification to everyone (targeted ones — rewards, replies — are logged where they are created)
      if (!body.target_user) await admin.from('audit_log').insert({ actor: me!.id, action: 'send', entity: 'notification', entity_id: n.id, label: title })
      return json({ ok: true, notification: n, ...r })
    }

    if (body.action === 'order_status') {
      const { data: o } = await admin.from('orders').select('id, order_no, status, user_id, driver_id, total, delivery, profiles(city)').eq('id', body.order_id).single()
      if (!o) return json({ error: 'not_found' }, 404)
      if (!isStaff && !(o.driver_id && o.driver_id === me?.id && !me?.blocked_at)) return json({ error: 'forbidden' }, 403)
      // "preparing" (or "ready") with no driver yet → every driver on duty hears the alert
      if ((o.status === 'preparing' || o.status === 'ready') && !o.driver_id) await tellDrivers(o)
      const { data: p } = await admin.from('profiles').select('lang').eq('id', o.user_id).single()
      const lang = (p?.lang && STATUS_TEXT[p.lang]) ? p.lang : 'ku'
      const title = `Sanad Order #${o.order_no}`
      const text = STATUS_TEXT[lang][o.status] ?? o.status
      const link = `/orders/${o.id}`
      const { data: n } = await admin.from('notifications').insert({ title, body: text, link, target_user: o.user_id, created_by: me!.id }).select().single()
      const { data: rows } = await admin.from('push_tokens').select('token').eq('user_id', o.user_id)
      const r = await pushToTokens(admin, (rows ?? []).map(x => x.token), { title, body: text, link, notification_id: n?.id })
      return json({ ok: true, ...r })
    }

    if (body.action === 'driver_accepted' || body.action === 'driver_released' || body.action === 'driver_delivered') {
      const { data: o } = await admin.from('orders').select('id, order_no, status, user_id, driver_id, total, collected_amount, delivery, profiles(city)').eq('id', body.order_id).single()
      if (!o) return json({ error: 'not_found' }, 404)
      const { data: drv } = await admin.from('profiles').select('full_name').eq('id', u.user.id).single()
      const a = { no: String(o.order_no), driver: drv?.full_name || '—', amount: iqd(o.collected_amount) }
      const link = `/orders/${o.id}`
      let sent = 0
      if (body.action === 'driver_accepted') {
        if (o.driver_id !== u.user.id) return json({ error: 'forbidden' }, 403)
        sent += await tellUsers(await staffIds(), 'accepted', a, link)
        sent += await tellUsers([o.user_id], 'yourDriver', a, link)
      } else if (body.action === 'driver_released') {
        if (!isStaff && me?.role !== 'driver') return json({ error: 'forbidden' }, 403)
        if (o.driver_id || !['preparing', 'ready'].includes(o.status)) return json({ ok: true, sent: 0 })
        if (!isStaff) sent += await tellUsers(await staffIds(), 'released', a, link)
        await tellDrivers(o, u.user.id)
      } else {
        if (o.driver_id !== u.user.id || o.status !== 'delivered') return json({ error: 'forbidden' }, 403)
        sent += await tellUsers([o.user_id], 'delivered', a, link)
        sent += await tellUsers(await staffIds(), 'deliveredStaff', a, link)
      }
      return json({ ok: true, sent })
    }

    if (body.action === 'new_order') {
      const { data: o } = await admin.from('orders').select('id, order_no, total, user_id, profiles(full_name, shop_name)').eq('id', body.order_id).single()
      if (!o || o.user_id !== u.user.id) return json({ error: 'forbidden' }, 403)
      const ids = await staffIds()
      if (!ids.length) return json({ ok: true, sent: 0 })
      // deno-lint-ignore no-explicit-any
      const who = (o as any).profiles?.shop_name || (o as any).profiles?.full_name || ''
      const title = `🛒 داواکاری نوێ #${o.order_no}`
      const text = `${who} · ${Number(o.total).toLocaleString('en-US')} IQD`
      const link = `/orders/${o.id}`
      await admin.from('notifications').insert(ids.map(id => ({ title, body: text, link, target_user: id, created_by: u.user.id })))
      const { data: rows } = await admin.from('push_tokens').select('token').in('user_id', ids)
      const r = await pushToTokens(admin, (rows ?? []).map(x => x.token), { title, body: text, link })
      return json({ ok: true, ...r })
    }

    if (body.action === 'support_message') {
      const { data: m } = await admin.from('support_messages').select('id, body, user_id, profiles(full_name)').eq('id', body.message_id).single()
      if (!m || m.user_id !== u.user.id) return json({ error: 'forbidden' }, 403)
      const ids = await staffIds()
      if (!ids.length) return json({ ok: true, sent: 0 })
      // deno-lint-ignore no-explicit-any
      const who = (m as any).profiles?.full_name || ''
      const title = `💬 نامەی نوێ · ${who}`.slice(0, 120)
      const text = String(m.body).slice(0, 200)
      const link = '/admin/support'
      await admin.from('notifications').insert(ids.map(id => ({ title, body: text, link, target_user: id, created_by: u.user.id })))
      const { data: rows } = await admin.from('push_tokens').select('token').in('user_id', ids)
      const r = await pushToTokens(admin, (rows ?? []).map(x => x.token), { title, body: text, link })
      return json({ ok: true, ...r })
    }

    if (body.action === 'support_reply') {
      if (!isStaff) return json({ error: 'forbidden' }, 403)
      const { data: m } = await admin.from('support_messages').select('id, reply, user_id').eq('id', body.message_id).single()
      if (!m?.reply) return json({ error: 'not_found' }, 404)
      const { data: p } = await admin.from('profiles').select('lang').eq('id', m.user_id).single()
      const title = REPLY_TEXT[p?.lang ?? 'ku'] ?? REPLY_TEXT.ku
      const text = String(m.reply).slice(0, 200)
      const link = '/support'
      const { data: n } = await admin.from('notifications').insert({ title, body: text, link, target_user: m.user_id, created_by: me!.id }).select().single()
      const { data: rows } = await admin.from('push_tokens').select('token').eq('user_id', m.user_id)
      const r = await pushToTokens(admin, (rows ?? []).map(x => x.token), { title, body: text, link, notification_id: n?.id })
      return json({ ok: true, ...r })
    }

    if (body.action === 'back_in_stock') {
      if (!isStaff) return json({ error: 'forbidden' }, 403)
      const pid = String(body.product_id ?? '')
      const { data: prod } = await admin.from('products').select('id, name, image_url, in_stock, categories(slug)').eq('id', pid).single()
      if (!prod?.in_stock) return json({ ok: true, sent: 0 })
      const { data: alerts } = await admin.from('stock_alerts').select('user_id, profiles(lang)').eq('product_id', pid).not('notified_at', 'is', null).is('pushed_at', null)
      if (!alerts?.length) return json({ ok: true, sent: 0 })
      // deno-lint-ignore no-explicit-any
      const link = `/c/${(prod as any).categories?.slug ?? ''}?p=${prod.id}`
      const byLang: Record<string, string[]> = {}
      // deno-lint-ignore no-explicit-any
      alerts.forEach((a: any) => { const l = BACK_TEXT[a.profiles?.lang] ? a.profiles.lang : 'ku'; (byLang[l] ??= []).push(a.user_id) })
      let sent = 0, failed = 0
      for (const [l, ids] of Object.entries(byLang)) {
        const { data: rows } = await admin.from('push_tokens').select('token').in('user_id', ids)
        const r = await pushToTokens(admin, (rows ?? []).map(x => x.token), { title: BACK_TEXT[l].title + prod.name, body: BACK_TEXT[l].body, image_url: prod.image_url, link })
        sent += r.sent; failed += r.failed
      }
      await admin.from('stock_alerts').update({ pushed_at: new Date().toISOString() }).eq('product_id', pid).in('user_id', alerts.map(a => a.user_id))
      return json({ ok: true, sent, failed, members: alerts.length })
    }

    return json({ error: 'unknown_action' }, 400)
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
