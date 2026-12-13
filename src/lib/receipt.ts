// Order receipt as a PDF, made entirely in the browser (no library, works offline).
// The page is drawn on a canvas, so Kurdish and Arabic letters join and run right-to-left
// exactly like in the app, then each page is placed as a JPEG in a small hand-written PDF.

export interface ReceiptLine { name: string; sub?: string; qty: string; price: string; total: string }
export interface ReceiptInput {
  rtl: boolean
  labels: {
    receipt: string; order: string; date: string; customer: string; address: string; payment: string; status: string
    item: string; qty: string; price: string; amount: string; subtotal: string; delivery: string; total: string; note: string
    thanks: string; page: string
  }
  orderNo: string
  date: string
  customer: string
  phone?: string
  address?: string
  payment?: string
  status: string
  note?: string
  items: ReceiptLine[]
  subtotal: string
  deliveryFee?: string
  total: string
  phones: string[]
  logoUrl: string
}

// A4 at 150 dpi
const W = 1240, H = 1754, M = 80
const INK = '#0b1220', MUTED = '#64748b', LINE = '#e2e8f0', BRAND = '#0284d6', SOFT = '#f1f5f9'
const FONT = '"Noto Kufi Arabic Variable", "Noto Kufi Arabic", system-ui, sans-serif'

function loadImage(src: string) {
  return new Promise<HTMLImageElement | null>(res => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => res(img)
    img.onerror = () => res(null)
    img.src = src
  })
}

type Align = 'start' | 'end' | 'center'

function painter(ctx: CanvasRenderingContext2D, rtl: boolean) {
  // x is measured from the reading start (the right edge in Kurdish / Arabic)
  const X = (x: number) => (rtl ? W - x : x)
  const fit = (s: string, max: number) => {
    if (ctx.measureText(s).width <= max) return s
    let lo = 0, hi = s.length
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (ctx.measureText(s.slice(0, mid) + '…').width <= max) lo = mid; else hi = mid - 1 }
    return s.slice(0, lo) + '…'
  }
  return {
    X,
    text(s: string, x: number, y: number, o: { size?: number; weight?: number; color?: string; align?: Align; max?: number; ltr?: boolean } = {}) {
      ctx.font = `${o.weight ?? 500} ${o.size ?? 24}px ${FONT}`
      ctx.fillStyle = o.color ?? INK
      ctx.direction = rtl ? 'rtl' : 'ltr'
      // Latin / numbers (phones, order no.) keep their own order inside Kurdish / Arabic text
      if (o.ltr && rtl) s = `\u2066${s}\u2069`
      const a = o.align ?? 'start'
      // canvas "left/right" are physical; turn the logical start/end into them
      ctx.textAlign = a === 'center' ? 'center' : (a === 'start') !== rtl ? 'left' : 'right'
      ctx.fillText(o.max ? fit(s, o.max) : s, X(x), y)
    },
    rect(x: number, y: number, w: number, h: number, color: string) {
      ctx.fillStyle = color
      ctx.fillRect(rtl ? W - x - w : x, y, w, h)
    },
    line(y: number, color = LINE, width = 2) { ctx.fillStyle = color; ctx.fillRect(M, y, W - 2 * M, width) }
  }
}

async function drawPages(r: ReceiptInput) {
  try { await Promise.all([document.fonts.load(`500 24px ${FONT}`, 'سڵاو abc'), document.fonts.load(`800 24px ${FONT}`, 'سڵاو abc')]) } catch { /* system font */ }
  const logo = await loadImage(r.logoUrl)

  // columns (from the reading start): item | qty | price | amount
  const cAmount = W - M - 20, cPrice = cAmount - 300, cQty = cPrice - 200
  const rowH = 74, firstTop = 700, nextTop = 260, bottom = H - 300
  const pages: HTMLCanvasElement[] = []
  let i = 0
  do {
    const c = document.createElement('canvas')
    c.width = W; c.height = H
    const ctx = c.getContext('2d')!
    const p = painter(ctx, r.rtl)
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H)
    const first = pages.length === 0

    // header: brand bar, logo, company, receipt title and number
    p.rect(0, 0, W, 14, BRAND)
    if (logo) {
      const h = 96, w = (logo.width / logo.height) * h
      ctx.drawImage(logo, r.rtl ? W - M - w : M, 60, w, h)
    }
    p.text('Sanad Company', M + (logo ? 120 : 0), 112, { size: 34, weight: 800, ltr: true })
    p.text('Sanad Order', M + (logo ? 120 : 0), 148, { size: 22, color: MUTED, ltr: true })
    p.text(r.labels.receipt, W - M, 104, { size: 40, weight: 800, align: 'end' })
    p.text(`#${r.orderNo}`, W - M, 150, { size: 28, weight: 700, color: BRAND, align: 'end', ltr: true })
    p.line(190)

    let y: number
    if (first) {
      // order facts in two columns
      const facts: [string, string | undefined, boolean?][] = [
        [r.labels.customer, [r.customer, r.phone].filter(Boolean).join(' · ')],
        [r.labels.date, r.date],
        [r.labels.address, r.address],
        [r.labels.payment, r.payment],
        [r.labels.status, r.status]
      ]
      const shown = facts.filter(f => f[1])
      const colW = (W - 2 * M - 40) / 2
      shown.forEach(([k, v], n) => {
        const col = n % 2, row = Math.floor(n / 2)
        const x = M + col * (colW + 40), yy = 250 + row * 112
        p.text(k, x, yy, { size: 20, color: MUTED })
        p.text(v!, x, yy + 40, { size: 25, weight: 700, max: colW })
      })
      y = firstTop - 70
    } else y = nextTop - 70

    // table header
    p.rect(M, y, W - 2 * M, 60, SOFT)
    p.text(r.labels.item, M + 20, y + 40, { size: 21, weight: 700, color: MUTED })
    p.text(r.labels.qty, cQty, y + 40, { size: 21, weight: 700, color: MUTED, align: 'center' })
    p.text(r.labels.price, cPrice, y + 40, { size: 21, weight: 700, color: MUTED, align: 'center' })
    p.text(r.labels.amount, cAmount, y + 40, { size: 21, weight: 700, color: MUTED, align: 'end' })
    y += 60

    const nameMax = cQty - 60 - (M + 20)
    while (i < r.items.length && y + rowH <= bottom) {
      const it = r.items[i]
      p.text(it.name, M + 20, y + (it.sub ? 36 : 46), { size: 24, weight: 700, max: nameMax })
      if (it.sub) p.text(it.sub, M + 20, y + 64, { size: 19, color: MUTED, max: nameMax })
      p.text(it.qty, cQty, y + 46, { size: 24, weight: 600, align: 'center', ltr: true })
      p.text(it.price, cPrice, y + 46, { size: 22, color: MUTED, align: 'center', max: 260 })
      p.text(it.total, cAmount, y + 46, { size: 24, weight: 700, align: 'end' })
      y += rowH
      p.line(y)
      i++
    }

    if (i >= r.items.length) {
      // totals (and the note) after the last line
      y += 30
      const tw = 520, tx = W - M - tw
      const row = (k: string, v: string, big = false) => {
        if (big) { p.rect(tx, y, tw, 74, INK) }
        p.text(k, tx + 24, y + (big ? 48 : 40), { size: big ? 26 : 22, weight: big ? 800 : 500, color: big ? '#fff' : MUTED })
        p.text(v, W - M - 24, y + (big ? 48 : 40), { size: big ? 30 : 24, weight: 800, color: big ? '#fff' : INK, align: 'end' })
        y += big ? 74 : 56
      }
      row(r.labels.subtotal, r.subtotal)
      if (r.deliveryFee) row(r.labels.delivery, r.deliveryFee)
      y += 8
      row(r.labels.total, r.total, true)
      if (r.note && y < H - 260) {
        y += 40
        p.text(`${r.labels.note}: ${r.note}`, M, y, { size: 21, color: MUTED, max: W - 2 * M })
      }
    }
    pages.push(c)
  } while (i < r.items.length)

  // footer on every page: thanks, phones, page number
  pages.forEach((c, n) => {
    const p = painter(c.getContext('2d')!, r.rtl)
    p.line(H - 170)
    p.text(r.labels.thanks, M, H - 112, { size: 24, weight: 700 })
    p.text(r.phones.map(x => `\u2066${x}\u2069`).join('  ·  '), M, H - 70, { size: 21, color: MUTED })
    if (pages.length > 1) p.text(`${r.labels.page} ${n + 1}/${pages.length}`, W - M, H - 70, { size: 20, color: MUTED, align: 'end' })
    p.rect(0, H - 14, W, 14, BRAND)
  })
  return pages
}

const jpeg = (c: HTMLCanvasElement) =>
  new Promise<Uint8Array>((res, rej) => c.toBlob(b => (b ? b.arrayBuffer().then(a => res(new Uint8Array(a)), rej) : rej(new Error('encode'))), 'image/jpeg', 0.9))

/** A minimal PDF: one A4 page per JPEG, each image filling its page. */
function pdfFromJpegs(imgs: Uint8Array[], w: number, h: number) {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let len = 0
  const push = (b: Uint8Array | string) => { const u = typeof b === 'string' ? enc.encode(b) : b; parts.push(u); len += u.length }
  const obj = (n: number, body: (Uint8Array | string)[]) => { offsets[n] = len; push(`${n} 0 obj\n`); body.forEach(push); push('\nendobj\n') }
  const PW = 595.28, PH = 841.89
  const n = imgs.length
  // 1 catalog, 2 pages, then per page: page, content, image
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  obj(1, ['<< /Type /Catalog /Pages 2 0 R >>'])
  obj(2, [`<< /Type /Pages /Count ${n} /Kids [${imgs.map((_, k) => `${3 + k * 3} 0 R`).join(' ')}] >>`])
  imgs.forEach((img, k) => {
    const pg = 3 + k * 3, ct = pg + 1, im = pg + 2
    const stream = `q ${PW} 0 0 ${PH} 0 0 cm /Im0 Do Q`
    obj(pg, [`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`])
    obj(ct, [`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`])
    obj(im, [`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`, img, '\nendstream'])
  })
  const total = 3 + n * 3
  const xref = len
  push(`xref\n0 ${total}\n0000000000 65535 f \n`)
  for (let k = 1; k < total; k++) push(`${String(offsets[k]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)
  return new Blob(parts as BlobPart[], { type: 'application/pdf' })
}

export async function receiptPdf(r: ReceiptInput) {
  const pages = await drawPages(r)
  return pdfFromJpegs(await Promise.all(pages.map(jpeg)), W, H)
}
