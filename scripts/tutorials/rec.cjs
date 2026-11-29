// Records a customer tutorial video of the real app (local build, sample data) with on-screen captions.
// usage: node rec.cjs <topic: order|address|track> <lang: ku|ar|en> <outDir> <publishableKey> <products.json>
const { chromium } = require('playwright')
const fs = require('fs')
const [topic, L, out, KEY, productsFile] = process.argv.slice(2)
const uid = '11111111-1111-1111-1111-111111111111'
const now = Date.now(), iso = d => new Date(now - d).toISOString()
const NAME = { ku: 'ئارام محەمەد', ar: 'آرام محمد', en: 'Aram Mohammed' }[L]
const profile = { id: uid, full_name: NAME, username: 'aram.paint', phone: '9647501234567', shop_name: null, city: 'Erbil', address: { ku: 'ئەنکاوە', ar: 'عنكاوا', en: 'Ankawa' }[L], role: 'customer', avatar_url: null, lang: L, notifications_seen_at: iso(0), created_at: iso(864e5 * 20), is_owner: false }
const real = JSON.parse(fs.readFileSync(productsFile, 'utf8'))

const C = require('./captions.cjs')[topic][L]

;(async () => {
  const b = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY, bypass: 'localhost,127.0.0.1' }, args: ['--ignore-certificate-errors'] })
  const ctx = await b.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36',
    geolocation: { latitude: 36.2297, longitude: 43.9940 }, permissions: ['geolocation'], locale: L === 'en' ? 'en-US' : 'ar-IQ'
  })
  await ctx.addInitScript(([lang, uid]) => {
    localStorage.setItem('so.lang', lang); localStorage.setItem('so.theme', 'light'); localStorage.setItem('so.country', JSON.stringify({ v: 'IQ', t: Date.now() }))
    localStorage.setItem(`sanad.tour.v1.customer.${uid}`, '1')
  }, [L, uid])

  // ---- sample data the app talks to ----
  const addresses = topic === 'order' ? [{ id: 'ad1', user_id: uid, label: { ku: 'دووکان', ar: 'المحل', en: 'Shop' }[L], contact_name: NAME, phone: '9647501234567', city: 'Erbil', details: { ku: 'ئەنکاوە، نزیک کڵێسای مار یوسف', ar: 'عنكاوا، قرب كنيسة مار يوسف', en: 'Ankawa, near Mar Youssif church' }[L], lat: 36.2297, lng: 43.994, is_default: true, created_at: iso(864e5) }] : []
  const cartOrder = { id: 'o9', order_no: 1053, user_id: uid, status: 'pending', note: null, total: 0, items_count: 0, created_at: iso(0), updated_at: iso(0), payment_method: 'cash', payment_status: 'unpaid', delivery: addresses[0] ? { label: addresses[0].label, name: NAME, phone: addresses[0].phone, city: 'Erbil', details: addresses[0].details, lat: 36.2297, lng: 43.994 } : null, profiles: profile }
  const trackOrder = { id: 'o1', order_no: 1042, user_id: uid, status: 'on_the_way', driver_id: 'd1', driver_accepted_at: iso(25 * 60e3), picked_up_at: iso(20 * 60e3), total: 290000, items_count: 4, created_at: iso(3 * 3600e3), updated_at: iso(60e3), payment_method: 'cash', payment_status: 'unpaid', note: null,
    delivery: { label: { ku: 'دووکان', ar: 'المحل', en: 'Shop' }[L], name: NAME, phone: '9647501234567', city: 'Erbil', details: { ku: 'ئەنکاوە', ar: 'عنكاوا', en: 'Ankawa' }[L], lat: 36.2297, lng: 43.994 }, profiles: profile }
  const doneOrder = { ...trackOrder, id: 'o2', order_no: 1031, status: 'delivered', delivered_at: iso(2 * 3600e3), collected_amount: 145000, total: 145000, created_at: iso(864e5), updated_at: iso(2 * 3600e3) }
  const pick = n => real.find(p => p.name === n) || real[0]
  const itemsOf = id => [[pick('ADAN Interior Paint'), 2], [pick('ADAN Water Stop 20kg'), 1]].map(([p, q], i) => ({ id: id + i, order_id: id, product_id: p.id, category_id: p.category_id, product_name: p.name, size: p.size, unit: p.unit, unit_price: p.price, quantity: q, line_total: p.price * q }))
  let placed = false, driverCalls = 0, cartItems = []

  await ctx.route(/supabase\.co/, async route => {
    const r = route.request(), u = r.url(), m = r.method()
    const json = (d, s = 200, extra = {}) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(d), headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-expose-headers': 'content-range', 'content-range': '0-0/1', ...extra } })
    const one = (r.headers()['accept'] || '').includes('vnd.pgrst.object')
    if (m === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (u.includes('/storage/')) return route.continue()
    if (u.includes('/auth/v1/user')) return json({ id: uid, email: 'aram@example.com', aud: 'authenticated', role: 'authenticated' })
    if (/\/rest\/v1\/(categories|products|subcategories|product_reviews)\b|\/rpc\/popular_products/.test(u) && m === 'GET') {
      const h = { ...r.headers() }; delete h.authorization; h.apikey = KEY
      return route.continue({ headers: h })
    }
    if (u.includes('/payment_methods')) return json([{ code: 'cash', name_ku: 'پارەدان لە کاتی گەیاندن', name_ar: 'الدفع عند الاستلام', name_en: 'Cash on delivery', is_enabled: true, sort_order: 1, logo_url: null }])
    if (u.includes('/user_addresses')) {
      if (m === 'POST') { const body = JSON.parse(r.postData() || '{}'); const a = { id: 'ad' + (addresses.length + 1), user_id: uid, created_at: iso(0), ...body }; addresses.unshift(a); return json(one ? a : [a], 201) }
      if (m === 'PATCH') return json([], 200)
      return json(one ? addresses[0] ?? null : addresses)
    }
    if (u.includes('/rpc/place_order')) {
      placed = true
      const body = JSON.parse(r.postData() || '{}')
      cartItems = (body.p_items || []).map((x, i) => { const pr = real.find(p => p.id === x.product_id) || real[0]; return { id: 'c' + i, order_id: 'o9', product_id: pr.id, category_id: pr.category_id, product_name: pr.name, size: pr.size, unit: pr.unit, unit_price: pr.price, quantity: x.quantity, line_total: pr.price * x.quantity } })
      cartOrder.total = cartItems.reduce((s, i) => s + i.line_total, 0); cartOrder.items_count = cartItems.reduce((s, i) => s + i.quantity, 0)
      return json(cartOrder)
    }
    if (u.includes('/rpc/order_driver')) {
      driverCalls++
      const t = Math.min(1, driverCalls / 6)
      return json({ id: 'd1', full_name: { ku: 'کاروان عومەر', ar: 'كاروان عمر', en: 'Karwan Omar' }[L], phone: '9647709998877', avatar_url: null, rating_avg: 4.8, rating_count: 23,
        location: { lat: 36.205 + (36.2297 - 36.205) * t * 0.8, lng: 44.018 + (43.994 - 44.018) * t * 0.8, heading: 0, updated_at: new Date().toISOString() } })
    }
    if (u.includes('/rpc/rate_delivery')) return json({ app_rating: 5, delivery_rating: 5, trust_rating: 5, comment: null, created_at: iso(0) })
    if (u.includes('/delivery_ratings')) return json(null)
    if (u.includes('/order_items')) { const id = (u.match(/order_id=eq\.([\w-]+)/) || [])[1] || 'o9'; return json(id === 'o9' ? cartItems : itemsOf(id)) }
    if (u.includes('/rest/v1/orders')) {
      const all = [...(placed ? [cartOrder] : []), trackOrder, doneOrder]
      const id = (u.match(/[?&]id=eq\.([\w-]+)/) || [])[1]
      if (u.includes('select=id') && u.includes('head')) return json([], 200, { 'content-range': '0-0/3' })
      return json(id ? (all.find(o => o.id === id) || all[0]) : all)
    }
    if (u.includes('/profiles')) return json(one ? profile : [profile])
    if (u.includes('/notifications')) return json([])
    if (u.includes('/rpc/')) return json(null)
    return json([])
  })

  const p = await ctx.newPage()
  p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 400)) })
  const base = 'http://localhost:4173/'
  const open = async route => { await p.goto(base + '#/' + route); await p.reload(); await p.waitForLoadState('networkidle').catch(() => {}) }
  await p.goto(base)
  await p.evaluate(s => localStorage.setItem('sb-sqyldiaacqcaozowrwgn-auth-token', JSON.stringify(s)), { access_token: 'x', refresh_token: 'y', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: { id: uid, email: 'aram@example.com', aud: 'authenticated', role: 'authenticated' } })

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
  const cap = async (n, text, hold = 2600) => {
    await overlay()
    await p.evaluate(([n, t]) => { const d = document.getElementById('tut-cap'); d.querySelector('b').textContent = n; d.querySelector('span').textContent = t; d.classList.remove('hide') }, [n, text])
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
  if (topic === 'order') {
    await open(''); await p.waitForTimeout(2500)
    await startRec(); await p.waitForTimeout(600)
    await cap('1', C[0])
    await tap(p.locator('[data-tour="brands"] a'))
    await p.waitForTimeout(1200)
    await cap('2', C[1])
    await tap(p.locator('main button.text-start', { hasText: 'ADAN Interior Paint' }))
    await p.waitForTimeout(900)
    await cap('3', C[2], 2400)
    await tap(p.locator('[role=dialog] button:has(svg.lucide-shopping-bag)'))
    await p.waitForTimeout(900)
    await cap('4', C[3], 1800)
    await tap(visible('[data-tour="nav-cart"]'))
    await p.waitForTimeout(1200)
    await cap('5', C[4], 2600)
    await p.mouse.wheel(0, 500); await p.waitForTimeout(1200)
    await cap('6', C[5], 2200)
    await tap(p.locator('main button.btn-primary').last())
    await p.waitForTimeout(1800)
    await cap('✓', C[6], 3200)
  }
  if (topic === 'address') {
    await open('account'); await p.waitForTimeout(2200)
    await startRec(); await p.waitForTimeout(600)
    await cap('1', C[0])
    await tap(p.locator('a[href="#/account/addresses"]'))
    await p.waitForTimeout(1000)
    await cap('2', C[1], 2000)
    await tap(p.locator('main button.btn-primary').first())
    await p.waitForTimeout(1000)
    await cap('3', C[2], 2200)
    await tap(p.locator('[role=dialog] button.btn-primary').first())
    await p.waitForTimeout(2200)
    await cap('4', C[3], 2000)
    await tap(p.locator('[role=dialog] .filter-chip').first())
    await type(p.locator('[role=dialog] input.field').nth(1), NAME)
    await type(p.locator('[role=dialog] input[type=tel]'), '0750 123 4567')
    await cap('5', C[4], 1800)
    await tap(p.locator('[role=dialog] button[aria-haspopup="dialog"]'))
    await p.waitForTimeout(800)
    await p.locator('input[inputmode="search"]').last().pressSequentially({ ku: 'هەولێر', ar: 'أربيل', en: 'Erbil' }[L], { delay: 90 })
    await p.waitForTimeout(900)
    await tap(p.locator('[role=dialog] ul button').first())
    await type(p.locator('[role=dialog] textarea'), { ku: 'ئەنکاوە، نزیک کڵێسای مار یوسف', ar: 'عنكاوا، قرب كنيسة مار يوسف', en: 'Ankawa, near Mar Youssif church' }[L])
    await cap('6', C[5], 1800)
    await tap(p.locator('[role=dialog] button.btn-primary').last())
    await p.waitForTimeout(1500)
    await cap('✓', C[6], 3000)
  }
  if (topic === 'track') {
    await open('orders'); await p.waitForTimeout(2200)
    await startRec(); await p.waitForTimeout(600)
    await cap('1', C[0])
    await tap(p.locator('a[href="#/orders/o1"]'))
    await p.waitForTimeout(2000)
    await cap('2', C[1], 3500)
    await p.mouse.wheel(0, 260); await p.waitForTimeout(800)
    await cap('3', C[2], 3500)
    await p.waitForTimeout(6000)
    await cap('4', C[3], 3000)
    await tap(p.locator('header button').first()); await tap(p.locator('a[href="#/orders/o2"]')); await p.waitForTimeout(2200)
    await p.mouse.wheel(0, 380); await p.waitForTimeout(900)
    await cap('5', C[4], 2400)
    for (const k of [0, 1, 2]) await tap(p.locator('[role=radiogroup]').nth(k).locator('button').nth(4))
    await type(p.locator('main textarea'), { ku: 'گەیاندنێکی خێرا و باش بوو، سوپاس', ar: 'توصيل سريع وممتاز، شكراً', en: 'Fast, friendly delivery — thanks!' }[L])
    await tap(p.locator('main button.btn-primary').last())
    await p.waitForTimeout(800)
    await cap('✓', C[5], 3000)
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
