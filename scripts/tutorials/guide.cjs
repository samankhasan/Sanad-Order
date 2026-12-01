// Builds the printable PDF guides (driver / admin) in ku, ar, en from the step screenshots + captions.
// usage: node guide.cjs <shotsDir> <outDir>   (shots: <topic>-<lang>-<n>.jpg, already resized)
const { chromium } = require('playwright')
const fs = require('fs'), path = require('path')
const [shots, out] = process.argv.slice(2)
const C = require('./captions2.cjs')
const font = f => 'data:font/woff2;base64,' + fs.readFileSync(path.join(__dirname, 'notif', f)).toString('base64')
const img = f => 'data:image/jpeg;base64,' + fs.readFileSync(f).toString('base64')
const logo = 'data:image/png;base64,' + fs.readFileSync('/home/user/Sanad-Order/public/brands/sanad.png').toString('base64')

const TXT = {
  ku: {
    driverTitle: 'ڕێنمایی گەیەنەر', adminTitle: 'ڕێنمایی بەڕێوەبەر', sub: 'Sanad Order · کۆمپانیای ساناد',
    intro: { driver: 'ئەم ڕێنماییە هەنگاو بە هەنگاو پیشانت دەدات چۆن داواکاری وەردەگریت، دەیگەیەنیت و پارەکە بە کۆمپانیا دەدەیتەوە.', admin: 'ئەم ڕێنماییە کارە سەرەکییەکانی بەڕێوەبەرایەتی پیشان دەدات: داواکاری، دلیڤەری و پارە، بەرهەم، و کرێی گەیاندن.' },
    sections: { driver: 'گەیاندنی داواکارییەک', 'admin-order': 'داواکاری و ناردن بۆ دلیڤەری', 'admin-cash': 'پارەی دلیڤەری و ڕاپۆرت', 'admin-product': 'زیادکردنی بەرهەم', 'admin-fees': 'کرێی گەیاندن' },
    tipsTitle: 'خاڵە گرنگەکان',
    tips: {
      driver: ['پێش دەستپێکردنی کار، لە شاشەی گەیاندن هەردوو دوگمەی «دەنگ» و «ئاگادارکردنەوە» چالاک بکە.', 'لە ئەپی ئەندرۆید شوێنەکەت لە کاتی گەیاندندا نوێ دەبێتەوە تەنانەت ئەگەر ئەپەکە لە پشتەوە بێت؛ لە iPhone ئەپەکە کراوە بهێڵەوە.', 'هەمیشە بڕی ڕاستەقینەی وەرگیراو بنووسە. ئەگەر جیاواز بوو لە کۆی داواکاری، ئەپەکە ئاگادارت دەکاتەوە.', 'پارەی لاتە بە کۆمپانیا بگەڕێنەوە؛ بەڕێوەبەر «وەرگرتنی پارە» دادەگرێت و باڵانسەکەت سفر دەبێتەوە.', 'کاتێک کار ناکەیت «لە کار نیم» هەڵبژێرە بۆ ئەوەی ئاگادارکردنەوەت بۆ نەیەت.'],
      admin: ['دۆخی «ئامادەکردن» ئاگادارکردنەوەی دەنگدار دەنێرێت بۆ هەموو دلیڤەرییەکانی لە کاردا.', 'دلیڤەری داواکارییەکە لە کۆگا وەردەگرێت؛ دوای ئەوە کڕیار و ئێوە شوێنی ڕاستەوخۆی دەبینن.', 'لە «سیستەم» تۆماری چالاکییەکان، هەڵەکان و باکئەپی ڕۆژانە هەن.', 'ئەکاونتی خاوەن (CEO) لەلایەن هیچ ئەدمینێکی ترەوە ناگۆڕدرێت، بلۆک ناکرێت و ناسڕێتەوە.', 'ڤیدیۆی هەموو ئەم هەنگاوانە لە هەژمار ← ڤیدیۆی فێرکاری هەن.']
    },
    step: 'هەنگاو', page: 'پەڕە'
  },
  ar: {
    driverTitle: 'دليل المندوب', adminTitle: 'دليل الإدارة', sub: 'Sanad Order · شركة سند',
    intro: { driver: 'يريك هذا الدليل خطوة بخطوة كيف تستلم الطلب وتوصله وتسلّم المبلغ للشركة.', admin: 'يعرض هذا الدليل أهم أعمال الإدارة: الطلبات، المندوبون والنقد، المنتجات، ورسوم التوصيل.' },
    sections: { driver: 'توصيل طلب', 'admin-order': 'الطلبات وإرسالها للمندوبين', 'admin-cash': 'نقد المندوبين والتقرير', 'admin-product': 'إضافة منتج', 'admin-fees': 'رسوم التوصيل' },
    tipsTitle: 'نقاط مهمة',
    tips: {
      driver: ['قبل بدء العمل فعّل زرّي «الصوت» و«الإشعارات» في شاشة التوصيل.', 'في تطبيق أندرويد يتحدّث موقعك أثناء التوصيل حتى والتطبيق في الخلفية؛ على آيفون أبقِ التطبيق مفتوحاً.', 'اكتب دائماً المبلغ المستلم فعلاً. إذا اختلف عن مجموع الطلب ينبهك التطبيق.', 'سلّم النقد الذي معك للشركة؛ يضغط المدير «استلام النقد» فيعود رصيدك إلى صفر.', 'عندما لا تعمل اختر «خارج العمل» حتى لا تصلك التنبيهات.'],
      admin: ['حالة «قيد التجهيز» ترسل تنبيهاً صوتياً لكل المندوبين في العمل.', 'يستلم المندوب الطلب من المستودع؛ بعدها ترى أنت والزبون موقعه المباشر.', 'في «النظام» سجل النشاط والأخطاء والنسخ الاحتياطي اليومي.', 'حساب المالك (CEO) لا يمكن لأي مدير آخر تعديله أو حظره أو حذفه.', 'فيديوهات كل هذه الخطوات في حسابي ← فيديوهات تعليمية.']
    },
    step: 'خطوة', page: 'صفحة'
  },
  en: {
    driverTitle: 'Driver guide', adminTitle: 'Admin guide', sub: 'Sanad Order · Sanad Company',
    intro: { driver: 'This guide shows, step by step, how to take an order, deliver it and hand the cash to the company.', admin: 'This guide shows the main admin tasks: orders, drivers and cash, products, and delivery fees.' },
    sections: { driver: 'Delivering an order', 'admin-order': 'Orders and sending them to drivers', 'admin-cash': 'Driver cash and report', 'admin-product': 'Adding a product', 'admin-fees': 'Delivery fees' },
    tipsTitle: 'Good to know',
    tips: {
      driver: ['Before you start, turn on both “Sound” and “Notifications” on the delivery screen.', 'In the Android app your location keeps updating during a delivery even in the background; on iPhone keep the app open.', 'Always enter the amount you actually received. If it differs from the order total, the app warns you.', 'Hand the cash you hold to the company; the admin taps “Receive cash” and your balance goes back to zero.', 'When you are not working, choose “Off duty” so you get no alerts.'],
      admin: ['The “Preparing” status sends a loud alert to every driver on duty.', 'The driver accepts the order at the warehouse; from then on you and the customer see their live location.', 'Under “System” you find the activity log, errors and the daily backup.', 'The owner (CEO) account cannot be changed, blocked or deleted by any other admin.', 'Videos of all these steps are in Account → Tutorial videos.']
    },
    step: 'Step', page: 'Page'
  }
}

const css = (dir) => `
@font-face { font-family: Kufi; src: url(${font('kufi-ar.woff2')}) format('woff2'); font-weight: 100 900; unicode-range: U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF, U+200C-200F, U+2066-2069; }
@font-face { font-family: Kufi; src: url(${font('kufi-lat.woff2')}) format('woff2'); font-weight: 100 900; }
@page { size: A4; margin: 14mm 14mm 16mm; }
* { box-sizing: border-box; } body { margin: 0; font-family: Kufi, sans-serif; color: #0b1220; direction: ${dir}; font-size: 11pt; line-height: 1.75; }
.cover { height: 250mm; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; page-break-after: always; }
.cover img { width: 70mm; } .cover h1 { font-size: 30pt; margin: 14mm 0 2mm; font-weight: 900; } .cover p { color: #475569; margin: 0; }
.stripe { height: 3mm; width: 60mm; border-radius: 2mm; margin-top: 10mm; background: linear-gradient(90deg,#e10e19,#f36f21,#f5c400,#4fa62f,#0284d6,#7c3aed); }
.intro { margin-top: 10mm; max-width: 130mm; font-size: 12pt; }
h2 { font-size: 17pt; font-weight: 900; margin: 0 0 5mm; padding-bottom: 2mm; border-bottom: 1mm solid #0b1220; page-break-after: avoid; }
section { page-break-before: always; }
.step { display: flex; gap: 7mm; align-items: center; margin-bottom: 6mm; page-break-inside: avoid; }
.step img { width: 46mm; border-radius: 4mm; border: 0.3mm solid #cbd5e1; box-shadow: 0 1mm 3mm rgba(0,0,0,.12); flex: none; }
.num { display: inline-grid; place-items: center; width: 9mm; height: 9mm; border-radius: 3mm; background: #e10e19; color: #fff; font-weight: 900; font-size: 12pt; margin-bottom: 2mm; }
.step p { margin: 0; font-size: 13pt; font-weight: 700; }
.tips li { margin-bottom: 3mm; } .tips { padding-inline-start: 6mm; font-size: 12pt; }
`

async function build(role, L, page) {
  const T = TXT[L], dir = L === 'en' ? 'ltr' : 'rtl'
  const topics = role === 'driver' ? ['driver'] : ['admin-order', 'admin-cash', 'admin-product', 'admin-fees']
  let html = `<!doctype html><html lang="${L === 'ku' ? 'ckb' : L}" dir="${dir}"><head><meta charset="utf-8"><style>${css(dir)}</style></head><body>
    <div class="cover"><img src="${logo}"><h1>${role === 'driver' ? T.driverTitle : T.adminTitle}</h1><p>${T.sub}</p><div class="stripe"></div><p class="intro">${T.intro[role]}</p></div>`
  for (const tp of topics) {
    const caps = C[tp][L]
    html += `<section><h2>${T.sections[tp]}</h2>`
    caps.forEach((c, i) => {
      const f = path.join(shots, `${tp}-${L}-${i}.jpg`)
      if (!fs.existsSync(f)) return
      html += `<div class="step"><img src="${img(f)}"><div><div class="num">${i === caps.length - 1 ? '✓' : i + 1}</div><p>${c}</p></div></div>`
    })
    html += `</section>`
  }
  html += `<section><h2>${T.tipsTitle}</h2><ul class="tips">${T.tips[role].map(x => `<li>${x}</li>`).join('')}</ul></section></body></html>`
  await page.setContent(html, { waitUntil: 'load' })
  await page.evaluate(() => document.fonts.ready)
  const file = path.join(out, `guide-${role}-${L}.pdf`)
  await page.pdf({ path: file, format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;font-size:8pt;color:#64748b;text-align:center">Sanad Order · <span class="pageNumber"></span> / <span class="totalPages"></span></div>`,
    margin: { top: '14mm', bottom: '16mm', left: '14mm', right: '14mm' } })
  console.log('pdf', file)
}

;(async () => {
  const b = await chromium.launch()
  const page = await b.newPage()
  for (const role of ['driver', 'admin']) for (const L of ['ku', 'ar', 'en']) await build(role, L, page)
  await b.close()
})()
