// Records staff tutorial videos (driver / admin) of the real app with sample data and captions.
// usage: node rec2.cjs <driver|admin-order|admin-cash|admin-product|admin-fees> <ku|ar|en> <outDir> <publishableKey> <products.json>
const { chromium } = require('playwright')
const fs = require('fs')
const [topic, L, out, KEY, productsFile] = process.argv.slice(2)
const role = topic === 'driver' ? 'driver' : 'admin'
const uid = '22222222-2222-2222-2222-222222222222'
const now = Date.now(), iso = d => new Date(now - d).toISOString()
const tr = o => o[L]
const NAME = tr({ ku: role === 'driver' ? 'کاروان عومەر' : 'سامان', ar: role === 'driver' ? 'كاروان عمر' : 'سامان', en: role === 'driver' ? 'Karwan Omar' : 'Saman' })
const CUST = tr({ ku: 'ئارام محەمەد', ar: 'آرام محمد', en: 'Aram Mohammed' })
const profile = { id: uid, full_name: NAME, username: role === 'driver' ? 'karwan' : 'saman', phone: '9647709998877', shop_name: null, city: 'Erbil', address: tr({ ku: 'هەولێر', ar: 'أربيل', en: 'Erbil' }), role, avatar_url: null, lang: L, notifications_seen_at: iso(0), created_at: iso(864e5 * 40), is_owner: role === 'admin', driver_online: true }
const real = JSON.parse(fs.readFileSync(productsFile, 'utf8'))
const C = require('./captions2.cjs')[topic][L]
const WH = { lat: 36.15493298484225, lng: 43.985534158661416 }

;(async () => {
  const b = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' }, args: ['--ignore-certificate-errors'] })
  const ctx = await b.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
    geolocation: { latitude: WH.lat + 0.0004, longitude: WH.lng + 0.0003 }, permissions: ['geolocation'], locale: L === 'en' ? 'en-US' : 'ar-IQ', acceptDownloads: true
  })
  await ctx.addInitScript(([lang, uid]) => {
    localStorage.setItem('so.lang', lang); localStorage.setItem('so.theme', 'light'); localStorage.setItem('so.country', JSON.stringify({ v: 'IQ', t: Date.now() }))
    for (const r of ['customer', 'driver', 'operator', 'admin']) localStorage.setItem(`sanad.tour.v1.${r}.${uid}`, '1')
    localStorage.setItem('sanad.driver.seenOrders', JSON.stringify(['a1', '#1051']))
  }, [L, uid])

  // ---- sample data ----
  const pick = n => real.find(p => p.name === n) || real[0]
  const delivery = { label: tr({ ku: 'دووکان', ar: 'المحل', en: 'Shop' }), name: CUST, phone: '9647501234567', city: 'Erbil', details: tr({ ku: 'ئەنکاوە، نزیک کڵێسای مار یوسف', ar: 'عنكاوا، قرب كنيسة مار يوسف', en: 'Ankawa, near Mar Youssif church' }), lat: 36.2297, lng: 43.994 }
  const custProfile = { full_name: CUST, phone: '9647501234567', shop_name: null, city: 'Erbil', address: delivery.details, username: 'aram.paint' }
  const orders = {
    o5: { id: 'o5', order_no: 1055, user_id: 'c1', status: 'confirmed', note: null, total: 103000, delivery_fee: 3000, items_count: 2, created_at: iso(40 * 60e3), updated_at: iso(30 * 60e3), payment_method: 'cash', payment_status: 'unpaid', delivery, profiles: custProfile, driver_id: null },
    o1: { id: 'o1', order_no: 1042, user_id: 'c1', status: 'on_the_way', note: null, total: 293000, delivery_fee: 3000, items_count: 4, created_at: iso(3 * 3600e3), updated_at: iso(60e3), payment_method: 'cash', payment_status: 'unpaid', delivery, profiles: custProfile, driver_id: 'd1', driver_accepted_at: iso(25 * 60e3), picked_up_at: iso(20 * 60e3) }
  }
  const itemsOf = id => [[pick('ADAN Interior Paint'), 2], [pick('ADAN Water Stop 20kg'), 1]].map(([p, q], i) => ({ id: id + i, order_id: id, product_id: p.id, category_id: p.category_id, product_name: p.name, size: p.size, unit: p.unit, unit_price: p.price, quantity: q, line_total: p.price * q }))
  let stage = 0, driverCalls = 0, cash = 435000, settled = 2405000
  const avail = { id: 'a1', order_no: 1051, status: 'preparing', total: 103000, items_count: 2, ready_at: iso(3 * 60e3), payment_status: 'unpaid', city: 'Erbil', area: delivery.details, lat: 36.2297, lng: 43.994 }
  const mineOrder = () => ({ ...avail, status: stage >= 2 ? 'on_the_way' : 'ready', note: null, name: CUST, phone: '9647501234567', details: delivery.details, label: delivery.label, driver_accepted_at: iso(60e3), items: [{ name: 'ADAN Interior Paint', size: '24', qty: 2 }] })
  const zones = [{ code: 'erbil', name_ku: 'ناو شاری هەولێر', name_ar: 'داخل مدينة أربيل', name_en: 'Erbil city', fee: 3000, sort_order: 1 }, { code: 'kurdistan', name_ku: 'دەوروبەری هەولێر و شارەکانی کوردستان', name_ar: 'ضواحي أربيل ومدن إقليم كردستان', name_en: 'Around Erbil & Kurdistan Region', fee: 5000, sort_order: 2 }, { code: 'iraq', name_ku: 'شارەکانی تری عێراق', name_ar: 'باقي مدن العراق', name_en: 'Rest of Iraq', fee: 8000, sort_order: 3 }]
  const places = { Erbil: 'erbil', Ankawa: 'erbil', Soran: 'kurdistan', Sulaymaniyah: 'kurdistan', Duhok: 'kurdistan', Kirkuk: 'iraq', Baghdad: 'iraq' }

  await ctx.route(/supabase\.co/, async route => {
    const r = route.request(), u = r.url(), m = r.method()
    const json = (d, s = 200, extra = {}) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(d), headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'content-range', 'content-range': '0-0/2', ...extra } })
    const one = (r.headers()['accept'] || '').includes('vnd.pgrst.object')
    const body = () => { try { return JSON.parse(r.postData() || '{}') } catch { return {} } }
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (u.includes('/storage/')) return route.continue()
    if (u.includes('/auth/v1/user')) return json({ id: uid, email: 'staff@example.com', aud: 'authenticated', role: 'authenticated' })
    if (/\/rest\/v1\/(categories|products|subcategories|product_reviews)\b|\/rpc\/popular_products/.test(u) && m === 'GET') {
      const h = { ...r.headers() }; delete h.authorization; h.apikey = KEY
      return route.continue({ headers: h })
    }
    if (u.includes('/functions/v1/translate')) return json({ ar: 'دهان داخلي عالي الجودة بلون ثابت وسهل الغسل.', en: 'Premium interior paint with lasting colour, easy to wash.', provider: 'mymemory' })
    if (u.includes('/functions/v1/')) return json({ ok: true, sent: 2 })
    // driver
    if (u.includes('/rpc/driver_status')) return json({ online: true, cash: stage >= 3 ? 103000 : 0 })
    if (u.includes('/rpc/driver_board')) return json({ available: stage === 0 ? [avail] : [], mine: stage >= 1 && stage < 3 ? [mineOrder()] : [], done: stage >= 3 ? [{ id: 'a1', order_no: 1051, total: 103000, collected: 103000, delivered_at: iso(5e3), city: 'Erbil', name: CUST, rating: null }] : [] })
    if (u.includes('/rpc/driver_accept')) { stage = 1; return json({ ...avail, status: 'ready' }) }
    if (u.includes('/rpc/driver_ping')) { if (stage === 1) stage = 2; return json(null) }
    if (u.includes('/rpc/driver_complete')) { stage = 3; return json({ ...avail, status: 'delivered' }) }
    if (u.includes('/rpc/driver_set_online')) return json(true)
    // admin
    if (u.includes('/rpc/order_driver')) { driverCalls++; const t = Math.min(1, driverCalls / 5); return json({ id: 'd1', full_name: tr({ ku: 'کاروان عومەر', ar: 'كاروان عمر', en: 'Karwan Omar' }), phone: '9647709998877', avatar_url: null, rating_avg: 4.8, rating_count: 23, location: { lat: 36.205 + (36.2297 - 36.205) * t * 0.8, lng: 44.018 + (43.994 - 44.018) * t * 0.8, heading: 0, updated_at: new Date().toISOString() } }) }
    if (u.includes('/rpc/admin_drivers')) return json([{ id: 'd1', full_name: tr({ ku: 'کاروان عومەر', ar: 'كاروان عمر', en: 'Karwan Omar' }), phone: '9647709998877', avatar_url: null, online: true, blocked: false, cash, collected_total: 2840000, settled_total: settled, delivered: 31, delivered_today: 4, active: 1, avg_minutes: 23, rating_avg: 4.8, rating_count: 23, last_seen: iso(60e3), last_settled: iso(864e5), push: true }])
    if (u.includes('/rpc/settle_driver')) { const a = Number(body().p_amount || 0); settled += a; cash -= a; return json(cash) }
    if (u.includes('/rpc/driver_report')) return json({ drivers: [{ id: 'd1', full_name: tr({ ku: 'کاروان عومەر', ar: 'كاروان عمر', en: 'Karwan Omar' }), phone: '9647709998877', delivered: 31, collected: 2840000, delivery_fees: 124000, settled, cash_now: cash, avg_minutes: 23, rating_avg: 4.8, rating_count: 23 }], rows: [] })
    if (u.includes('/rpc/admin_driver_detail')) return json({ orders: [], settlements: [] })
    if (u.includes('/delivery_zones')) { if (m === 'PATCH') { const code = (u.match(/code=eq\.(\w+)/) || [])[1]; const z = zones.find(x => x.code === code); if (z) z.fee = Number(body().fee) } return json(m === 'PATCH' ? [] : zones) }
    if (u.includes('/delivery_places')) { if (m === 'PATCH') { const c = decodeURIComponent((u.match(/city=eq\.([^&]+)/) || [])[1] || ''); places[c] = body().zone } return json(m === 'PATCH' ? [] : Object.entries(places).map(([city, zone]) => ({ city, zone }))) }
    if (u.includes('/rpc/visit_stats')) return json({ message: 'n/a' }, 400)
    if (u.includes('/order_items')) return json(itemsOf((u.match(/order_id=eq\.([\w-]+)/) || [])[1] || 'o5'))
    if (u.includes('/rest/v1/orders')) {
      if (m === 'PATCH') { const id = (u.match(/[?&]id=eq\.([\w-]+)/) || [])[1]; if (orders[id]) Object.assign(orders[id], body(), { updated_at: new Date().toISOString() }); return json([], 200) }
      const id = (u.match(/[?&]id=eq\.([\w-]+)/) || [])[1]
      const all = Object.values(orders)
      return json(id ? (orders[id] || all[0]) : all)
    }
    if (u.includes('/rest/v1/products') && m !== 'GET') return json(one ? { id: 'new' } : [{ id: 'new' }], 201)
    if (u.includes('/profiles')) return json(one ? profile : [profile])
    if (u.includes('/payment_methods')) return json([{ code: 'cash', name_ku: 'پارەدان لە کاتی گەیاندن', name_ar: 'الدفع عند الاستلام', name_en: 'Cash on delivery', is_enabled: true, sort_order: 1, logo_url: null }])
    if (u.includes('/delivery_ratings')) return json(null)
    if (u.includes('/notifications')) return json([])
    if (u.includes('/app_errors') && m === 'HEAD') return route.fulfill({ status: 200, headers: { 'content-range': '0-0/0', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range' } })
    if (u.includes('/rpc/')) return json(null)
    return json([])
  })

  const p = await ctx.newPage()
  p.on('pageerror', e => console.log('PAGEERR', e.message))
  const base = 'http://localhost:4173/'
  const open = async route => { await p.goto(base + '#/' + route); await p.reload(); await p.waitForLoadState('networkidle').catch(() => {}) }
  await p.goto(base)
  await p.evaluate(s => localStorage.setItem('sb-sqyldiaacqcaozowrwgn-auth-token', JSON.stringify(s)), { access_token: 'x', refresh_token: 'y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: { id: uid, email: 'staff@example.com', aud: 'authenticated', role: 'authenticated' } })

  // ---- full-resolution recording: Chrome screencast frames (Playwright's own video is capped at 1x) ----
  const frameDir = `${out}/frames-${topic}-${L}`; fs.mkdirSync(frameDir, { recursive: true })
  const frames = []
  let recording = false
  const cdp = await ctx.newCDPSession(p)
  cdp.on('Page.screencastFrame', async f => {
    cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
    if (!recording) return
    const file = `${frameDir}/${String(frames.length).padStart(5, '0')}.jpg`
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'))
    frames.push({ file, t: f.metadata.timestamp })
  })
  const startRec = async () => { recording = true; await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 780, maxHeight: 1688, everyNthFrame: 1 }) }

  // ---- helpers: caption bar, tap ripple, slow typing ----
  const overlay = async () => p.evaluate(dir => {
    if (document.getElementById('tut-cap')) return
    const st = document.createElement('style')
    st.textContent = `#tut-cap{position:fixed;left:12px;right:12px;top:calc(var(--sat,0px) + 10px);pointer-events:none;z-index:9999;direction:${dir};font-family:inherit;
      background:rgba(11,18,32,.92);color:#fff;border-radius:20px;padding:14px 16px;display:flex;gap:12px;align-items:center;box-shadow:0 12px 30px rgba(0,0,0,.35);
      transition:opacity .25s, transform .25s} #tut-cap.hide{opacity:0;transform:translateY(-10px)}
      #tut-cap b{flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:12px;background:#e10e19;font-size:17px}
      #tut-cap span{font-size:16px;font-weight:800;line-height:1.5}
      .tut-tap{position:fixed;z-index:10000;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(225,14,25,.35);border:3px solid #e10e19;pointer-events:none;animation:tutTap .7s ease-out forwards}
      @keyframes tutTap{0%{transform:scale(.4);opacity:1}100%{transform:scale(1.5);opacity:0}}`
    document.head.appendChild(st)
    const d = document.createElement('div'); d.id = 'tut-cap'; d.className = 'hide'; d.innerHTML = '<b></b><span></span>'; document.body.appendChild(d)
  }, L === 'en' ? 'ltr' : 'rtl')
  let shotN = 0
  const cap = async (n, text, hold = 2600) => {
    await overlay()
    await p.evaluate(([n, t]) => { const d = document.getElementById('tut-cap'); d.querySelector('b').textContent = n; d.querySelector('span').textContent = t; d.classList.remove('hide') }, [n, text])
    if (process.env.SHOTS) { // still image of this step for the PDF guides (without the caption bar)
      await p.waitForTimeout(500); await p.evaluate(() => document.getElementById('tut-cap').style.visibility = 'hidden')
      fs.mkdirSync(`${out}/shots`, { recursive: true }); await p.screenshot({ path: `${out}/shots/${topic}-${L}-${shotN++}.jpg`, type: 'jpeg', quality: 82 })
      await p.evaluate(() => document.getElementById('tut-cap').style.visibility = '')
    }
    await p.waitForTimeout(hold)
  }
  const hideCap = () => p.evaluate(() => document.getElementById('tut-cap')?.classList.add('hide'))
  const tap = async loc => {
    const el = loc.first(); await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(350)
    const bb = await el.boundingBox()
    if (bb) await p.evaluate(([x, y]) => { const t = document.createElement('div'); t.className = 'tut-tap'; t.style.left = x + 'px'; t.style.top = y + 'px'; document.body.appendChild(t); setTimeout(() => t.remove(), 800) }, [bb.x + bb.width / 2, bb.y + bb.height / 2])
    await p.waitForTimeout(250); await el.click(); await p.waitForTimeout(700)
  }
  const type = async (loc, text) => { await tap(loc); await loc.first().fill(''); await loc.first().pressSequentially(text, { delay: 70 }); await p.waitForTimeout(300) }
  const visible = sel => p.locator(sel).locator('visible=true')

  // ---- the topics ----
  const T = (ku, ar, en) => tr({ ku, ar, en })
  if (topic === 'driver') {
    await open('delivery'); await p.waitForTimeout(2500)
    await startRec(); await p.waitForTimeout(600)
    await cap('1', C[0], 2800)
    await cap('2', C[1], 3000)
    await tap(p.locator('main a', { hasText: T('بڕۆ بۆ کۆگا', 'التوجه للمستودع', 'Go to warehouse') }).first().or(p.locator('main a.bg-orange-500')))
    await cap('3', C[2], 2600)
    await tap(p.locator('main button.bg-blue-600').first())
    await p.waitForTimeout(1800)
    await cap('4', C[3], 3200)
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(500)
    await p.mouse.wheel(0, 420); await p.waitForTimeout(800)
    await cap('5', C[4], 2800)
    await p.mouse.wheel(0, 700); await p.waitForTimeout(900)
    await cap('6', C[5], 2600)
    await tap(p.locator('main button.bg-emerald-600').last())
    await p.waitForTimeout(1500)
    await cap('✓', C[6], 3000)
  }
  if (topic === 'admin-order') {
    await open('admin/orders'); await p.waitForTimeout(2500)
    await startRec(); await p.waitForTimeout(600)
    await cap('1', C[0], 2400)
    await tap(p.locator('a[href="#/orders/o5"]'))
    await p.waitForTimeout(1500)
    await p.mouse.wheel(0, 1400); await p.waitForTimeout(900)
    await cap('2', C[1], 2800)
    await tap(p.locator('main section .grid button').nth(2))
    await p.waitForTimeout(1200)
    await cap('3', C[2], 3200)
    await p.goBack(); await p.waitForTimeout(1500)
    await cap('4', C[3], 2200)
    await tap(p.locator('a[href="#/orders/o1"]'))
    await p.waitForTimeout(2500)
    await cap('5', C[4], 4200)
    await p.waitForTimeout(4000)
    await cap('✓', C[5], 2800)
  }
  if (topic === 'admin-cash') {
    await open('admin/drivers'); await p.waitForTimeout(2500)
    await startRec(); await p.waitForTimeout(600)
    await cap('1', C[0], 2800)
    await p.mouse.wheel(0, 300); await p.waitForTimeout(700)
    await cap('2', C[1], 2400)
    await tap(p.locator('main button.bg-amber-500').first())
    await p.waitForTimeout(900)
    await cap('3', C[2], 2600)
    await tap(p.locator('[role=dialog] button.bg-amber-500').last())
    await p.waitForTimeout(1600)
    await cap('4', C[3], 2400)
    await p.evaluate(() => window.scrollTo(0, 0)); await p.waitForTimeout(400)
    await tap(p.locator('main .grid.grid-cols-2 button').nth(1))
    await p.waitForTimeout(1500)
    await cap('5', C[4], 3000)
    await tap(p.locator('main button.bg-emerald-600').first())
    await p.waitForTimeout(1200)
    await cap('✓', C[5], 2800)
  }
  if (topic === 'admin-product') {
    await open('admin/products'); await p.waitForTimeout(2500)
    await startRec(); await p.waitForTimeout(600)
    await cap('1', C[0], 2200)
    await tap(p.locator('main button.btn-primary').first())
    await p.waitForTimeout(1000)
    await cap('2', C[1], 2400)
    const field = i => p.locator('[role=dialog] input.field').nth(i)
    await type(field(0), 'ADAN Interior Paint')
    await type(field(1), '50000')
    await type(p.locator('[role=dialog] input[placeholder^="18L"]'), '24kg')
    await cap('3', C[2], 2400)
    await type(p.locator('[role=dialog] textarea'), T('بۆیەی ناوەوەی پلەبەرز، ڕەنگی جێگیر و شۆردنەوەی ئاسان.', 'بۆیەی ناوەوەی پلەبەرز، ڕەنگی جێگیر و شۆردنەوەی ئاسان.', 'بۆیەی ناوەوەی پلەبەرز، ڕەنگی جێگیر و شۆردنەوەی ئاسان.'))
    await cap('4', C[3], 2400)
    await tap(p.locator('[role=dialog] button:has(svg.lucide-languages)'))
    await p.waitForTimeout(1200)
    await tap(p.locator('[role=dialog] button', { hasText: 'العربية' }))
    await p.waitForTimeout(1200)
    await tap(p.locator('[role=dialog] button', { hasText: 'English' }))
    await p.waitForTimeout(1200)
    await cap('5', C[4], 2200)
    await tap(p.locator('[role=dialog] button.btn-primary').last())
    await p.waitForTimeout(1400)
    await cap('✓', C[5], 2600)
  }
  if (topic === 'admin-fees') {
    await open('admin/delivery-fees'); await p.waitForTimeout(2500)
    await startRec(); await p.waitForTimeout(600)
    await cap('1', C[0], 2800)
    await type(p.locator('main input[inputmode="numeric"]').nth(1), '6000')
    await cap('2', C[1], 2200)
    await tap(p.locator('main button.btn-primary').first())
    await p.waitForTimeout(1200)
    await cap('3', C[2], 2400)
    await type(p.locator('main input.field').last(), T('کەرکووک', 'كركوك', 'Kirkuk'))
    await p.waitForTimeout(800)
    await cap('4', C[3], 2200)
    await tap(p.locator('main li button').nth(1))
    await p.waitForTimeout(1200)
    await cap('✓', C[4], 2800)
  }
  await hideCap(); await p.waitForTimeout(700)
  recording = false
  await cdp.send('Page.stopScreencast').catch(() => {})
  await ctx.close(); await b.close()
  // frames arrive only when the screen changes: hold each one until the next (ffmpeg concat with durations)
  const lines = ['ffconcat version 1.0']
  frames.forEach((f, k) => { const next = frames[k + 1]; lines.push(`file '${f.file}'`, `duration ${Math.max(0.033, next ? next.t - f.t : 1).toFixed(3)}`) })
  lines.push(`file '${frames[frames.length - 1].file}'`)
  fs.writeFileSync(`${frameDir}/list.txt`, lines.join('\n'))
  console.log('recorded', topic, L)
})()
