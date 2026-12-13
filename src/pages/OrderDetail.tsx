import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AtSign, Check, FileDown, MapPin, MessageCircle, Phone, Printer, RotateCcw, XCircle } from 'lucide-react'
import { placeLabel } from '../lib/iraq'
import { usePrefs } from '../context/PrefsContext'
import { useAuth } from '../context/AuthContext'
import { useCart } from '../context/CartContext'
import { useToast } from '../context/ToastContext'
import { supabase } from '../lib/supabase'
import { notify } from '../lib/push'
import { ErrorBox, PageHeader, Skeleton, Spinner, StatusBadge } from '../components/ui'
import { assetUrl, cn, dateTime, money } from '../lib/format'
import { ORDER_WHATSAPP, SUPPORT_PHONES, whatsappLink } from '../lib/contact'
import DeliveryCard from '../components/address/DeliveryCard'
import OrderDelivery from '../components/delivery/OrderDelivery'
import PaymentLogo, { paymentName } from '../components/PaymentLogo'
import { mapsLink, usePaymentMethods } from '../lib/data'
import { ORDER_FLOW, type Order, type OrderItem, type OrderStatus, type Product } from '../lib/types'

export default function OrderDetail() {
  const { id } = useParams()
  const { t, lang } = usePrefs()
  // staff = admin or operator: both handle orders (status, payment, customer contact)
  const { isStaff: isAdmin, session } = useAuth()
  const cart = useCart()
  const toast = useToast()
  const nav = useNavigate()
  const [order, setOrder] = useState<Order | null>(null)
  const [items, setItems] = useState<OrderItem[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const { methods } = usePaymentMethods()

  const load = useCallback(async () => {
    const [o, it] = await Promise.all([
      supabase.from('orders').select('*, profiles!orders_user_id_fkey(full_name, phone, shop_name, city, address, username)').eq('id', id!).single(),
      supabase.from('order_items').select('*').eq('order_id', id!)
    ])
    if (o.error) { setError(o.error.message); return }
    setOrder(o.data as Order)
    setItems((it.data as OrderItem[]) ?? [])
  }, [id])

  useEffect(() => {
    load()
    const ch = supabase.channel(`order-${id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders', filter: `id=eq.${id}` }, load)
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [id, load])

  async function setStatus(s: OrderStatus) {
    setBusy(s)
    const { error } = await supabase.from('orders').update({ status: s }).eq('id', id!)
    setBusy(null)
    if (error) toast(error.message, 'error'); else { toast(t('saved')); load(); notify({ action: 'order_status', order_id: id }) }
  }

  async function setPaid(paid: boolean) {
    setBusy('pay')
    const { error } = await supabase.from('orders').update({ payment_status: paid ? 'paid' : 'unpaid', paid_at: paid ? new Date().toISOString() : null }).eq('id', id!)
    setBusy(null)
    if (error) toast(error.message, 'error'); else { toast(t('saved')); load() }
  }

  async function cancel() {
    if (!confirm(t('confirmCancel'))) return
    setBusy('cancel')
    const { error } = await supabase.rpc('cancel_my_order', { p_order: id })
    setBusy(null)
    if (error) toast(error.message, 'error'); else load()
  }

  async function reorder() {
    const ids = items?.map(i => i.product_id).filter(Boolean) as string[]
    const { data } = await supabase.from('products').select('*').in('id', ids).eq('is_active', true)
    ;(data as Product[] | null)?.forEach(p => {
      const q = items?.find(i => i.product_id === p.id)?.quantity ?? 1
      cart.add(p, q)
    })
    nav('/cart')
  }

  /** Customer → a WhatsApp message to Sanad (order number, items, delivery location, total) ready to send.
   *  Staff → a WhatsApp chat with the customer about this order. */
  function whatsapp() {
    if (!order || !items) return
    const d = order.delivery
    const pay = methods?.find(m => m.code === (order.payment_method ?? 'cash'))
    const forCompany = !isAdmin || order.user_id === session?.user.id
    const who = d?.name || order.profiles?.full_name || order.profiles?.shop_name || ''
    const tel = String(d?.phone || order.profiles?.phone || '').replace(/\D/g, '')
    const where = d ? [d.label, placeLabel(d.city, lang), d.details].filter(Boolean).join(' — ') : [placeLabel(order.profiles?.city, lang), order.profiles?.address].filter(Boolean).join(' — ')
    const lines: (string | null)[] = [
      forCompany ? t('waOrderGreeting') : null,
      `*Sanad Order #${order.order_no}*`,
      `🗓 ${dateTime(order.created_at, lang)}`,
      who || tel ? `👤 ${[who, tel && `+${tel}`].filter(Boolean).join(' · ')}` : null,
      where ? `📍 ${where}` : null,
      d?.lat != null && d?.lng != null ? `🗺 ${mapsLink(d.lat, d.lng)}` : null,
      '',
      ...items.map(i => `• ${i.product_name}${i.size ? ` (${i.size})` : ''} × ${i.quantity} = ${money(i.line_total, lang)}`),
      '',
      Number(order.delivery_fee) > 0 ? `🚚 ${t('deliveryFee')}: ${money(Number(order.delivery_fee), lang)}` : null,
      `💰 ${t('total')}: *${money(order.total, lang)}*`,
      pay ? `💳 ${paymentName(pay, lang)}` : null,
      `📦 ${t(`status_${order.status}` as const)}`,
      order.note ? `📝 ${order.note}` : null
    ]
    const to = forCompany ? ORDER_WHATSAPP.e164 : (d?.phone || order.profiles?.phone || '').replace(/\D/g, '')
    window.open(whatsappLink(to, lines.filter(l => l !== null).join('\n')), '_blank', 'noopener')
  }

  /** PDF receipt: share sheet on the phone (WhatsApp, Files…), a download in the browser */
  async function receipt() {
    if (!order || !items) return
    setBusy('pdf')
    try {
      const [{ receiptPdf }, { saveFile }] = await Promise.all([import('../lib/receipt'), import('../lib/xlsx')])
      const d = order.delivery
      const pay = methods?.find(m => m.code === (order.payment_method ?? 'cash'))
      const fee = Number(order.delivery_fee) || 0
      const sub = items.reduce((s, i) => s + Number(i.line_total), 0)
      const blob = await receiptPdf({
        rtl: lang !== 'en',
        labels: {
          receipt: t('receipt'), order: t('order'), date: t('date'), customer: t('customer'), address: t('address'), payment: t('paymentMethod'),
          status: t('status'), item: t('product'), qty: t('quantity'), price: t('unitPrice'), amount: t('amount'), subtotal: t('subtotal'),
          delivery: t('deliveryFee'), total: t('total'), note: t('note'), thanks: t('receiptThanks'), page: t('page')
        },
        orderNo: String(order.order_no),
        date: dateTime(order.created_at, lang),
        customer: d?.name || order.profiles?.full_name || order.profiles?.shop_name || '—',
        phone: (x => x && `\u2066+${x}\u2069`)(String(d?.phone || order.profiles?.phone || '').replace(/\D/g, '')) || undefined,
        address: d ? [placeLabel(d.city, lang), d.label, d.details].filter(Boolean).join(' — ') : [placeLabel(order.profiles?.city, lang), order.profiles?.address].filter(Boolean).join(' — '),
        payment: pay ? paymentName(pay, lang) : undefined,
        status: t(`status_${order.status}` as const),
        note: order.note || undefined,
        items: items.map(i => ({ name: i.product_name, sub: i.size || undefined, qty: String(i.quantity), price: money(i.unit_price, lang), total: money(i.line_total, lang) })),
        subtotal: money(sub, lang),
        deliveryFee: fee > 0 ? money(fee, lang) : undefined,
        total: money(order.total, lang),
        phones: SUPPORT_PHONES.map(p => p.display),
        logoUrl: assetUrl('brands/sanad-mark.png')
      })
      await saveFile(blob, `Sanad-Order-${order.order_no}.pdf`)
    } catch (e) { toast((e as Error).message, 'error') }
    setBusy(null)
  }

  if (error) return <><PageHeader title={t('order')} back /><ErrorBox message={error} onRetry={load} /></>
  if (!order) return <><PageHeader title={t('order')} back /><div className="space-y-3 p-4"><Skeleton className="h-40 rounded-3xl" /><Skeleton className="h-64 rounded-3xl" /></div></>

  const stepIndex = ORDER_FLOW.indexOf(order.status)
  const cancelled = order.status === 'cancelled'

  return (
    <div>
      <PageHeader back title={<span dir="ltr">{t('order')} #{order.order_no}</span>} subtitle={dateTime(order.created_at, lang)}
        right={<button aria-label={t('print')} onClick={() => window.print()} className="icon-btn -me-2"><Printer className="size-5" /></button>} />

      <div className="page-narrow px-g space-y-4 pb-4">
        {/* printed invoice header */}
        <div className="hidden print:block">
          <div className="flex items-center justify-between gap-6 border-b-2 border-black pb-4">
            <div className="flex items-center gap-4">
              <img src={assetUrl('brands/sanad.png')} alt="Sanad Company" className="h-24 w-auto" />
              <div>
                <p className="text-2xl font-black">Sanad Company</p>
                <p className="text-sm">کۆمپانیای ساناد · شركة ساناد</p>
              </div>
            </div>
            <div className="text-end">
              <p className="text-xl font-black">{t('invoice')}</p>
              <p className="text-lg font-bold" dir="ltr">#{order.order_no}</p>
              <p className="text-sm">{t('date')}: {dateTime(order.created_at, lang)}</p>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-sm">
            <p><b>{t('customer')}:</b> {order.profiles?.full_name || '—'}</p>
            {order.profiles?.phone && <p dir="ltr"><b>{t('phone')}:</b> +{order.profiles.phone}</p>}
            {order.delivery
              ? <p><b>{t('address')}:</b> {[order.delivery.label, placeLabel(order.delivery.city, lang), order.delivery.details].filter(Boolean).join(' — ')}</p>
              : (order.profiles?.city || order.profiles?.address) && <p><b>{t('address')}:</b> {[placeLabel(order.profiles?.city, lang), order.profiles?.address].filter(Boolean).join(' — ')}</p>}
          </div>
          <div className="mt-3 h-1.5 sanad-stripe [print-color-adjust:exact] [-webkit-print-color-adjust:exact]" />
        </div>
        {/* status timeline */}
        <section className="card no-print p-5">
          <div className="mb-4 flex items-center justify-between"><StatusBadge status={order.status} /><span className="text-xs font-semibold text-2">{dateTime(order.updated_at, lang)}</span></div>
          {!cancelled ? (
            <ol className="flex items-start">
              {ORDER_FLOW.map((s, i) => (
                <li key={s} className="relative flex flex-1 flex-col items-center text-center">
                  {i > 0 && <span className={cn('absolute top-4 h-1 w-full', i <= stepIndex ? 'bg-emerald-500' : 'surface-2')} style={{ insetInlineEnd: '50%' }} />}
                  <span className={cn('relative z-10 grid size-9 place-items-center rounded-full border-4 border-[var(--surface)] text-white transition', i <= stepIndex ? 'bg-emerald-500' : 'surface-2 text-2')}>
                    {i <= stepIndex ? <Check className="size-4" strokeWidth={3} /> : <span className="text-xs font-bold">{i + 1}</span>}
                  </span>
                  <span className={cn('mt-1.5 w-full break-words px-0.5 text-[9px] font-bold leading-tight sm:text-[11px]', i <= stepIndex ? '' : 'text-2')}>{t(`status_${s}` as const)}</span>
                </li>
              ))}
            </ol>
          ) : <p className="flex items-center gap-2 text-sm font-bold text-rose-600"><XCircle className="size-5" />{t('status_cancelled')}</p>}
        </section>

        {/* driver, live map, handover, delivery rating */}
        <OrderDelivery order={order} staff={isAdmin} mine={order.user_id === session?.user.id} onChanged={load} />

        {/* customer (admin view) */}
        {isAdmin && order.profiles && (
          <section className="card no-print p-4">
            <p className="label">{t('customer')}</p>
            <p className="text-lg font-extrabold">{order.profiles.full_name || '—'}</p>
            <div className="mt-2 flex flex-wrap gap-2 text-sm">
              {order.profiles.username && <span className="chip surface-2" dir="ltr"><AtSign className="size-3.5" />{order.profiles.username}</span>}
              {order.profiles.phone && <a href={`tel:+${order.profiles.phone}`} className="chip min-h-9 surface-2" dir="ltr"><Phone className="size-3.5" />+{order.profiles.phone}</a>}
            </div>
            {(order.profiles.city || order.profiles.address) && (
              <p className="mt-3 flex items-start gap-2 rounded-2xl surface-2 p-3 text-sm"><MapPin className="mt-0.5 size-4 shrink-0 text-2" />
                <span><b>{placeLabel(order.profiles.city, lang)}</b>{order.profiles.address && ` — ${order.profiles.address}`}</span></p>
            )}
          </section>
        )}

        {/* items */}
        <section className="card overflow-hidden">
          <ul className="divide-y divide-[var(--border)]">
            {items?.map(i => (
              <li key={i.id} className="flex items-center gap-3 p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl surface-2 text-sm font-black" dir="ltr">×{i.quantity}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold">{i.product_name}</p>
                  <p className="text-xs text-2" dir="ltr">{[i.size, money(i.unit_price, lang)].filter(Boolean).join(' · ')}</p>
                </div>
                <span className="text-sm font-extrabold" dir="ltr">{money(i.line_total, lang)}</span>
              </li>
            ))}
          </ul>
          {/* subtotal + delivery fee (orders placed before delivery fees existed have none) */}
          {Number(order.delivery_fee) > 0 && (
            <div className="space-y-1 border-t border-theme px-4 pt-3 text-sm text-2">
              <div className="flex items-center justify-between"><span>{t('subtotal')}</span><span dir="ltr">{money(Number(order.total) - Number(order.delivery_fee), lang)}</span></div>
              <div className="flex items-center justify-between"><span>{t('deliveryFee')}</span><span dir="ltr">{money(Number(order.delivery_fee), lang)}</span></div>
            </div>
          )}
          <div className="flex items-center justify-between border-t border-theme surface-2 px-4 py-4">
            <span className="font-bold">{t('total')}</span>
            <span className="text-xl font-black" dir="ltr">{money(order.total, lang)}</span>
          </div>
        </section>

        {order.delivery && <DeliveryCard d={order.delivery} />}

        {/* payment */}
        {(() => {
          const pm = methods?.find(m => m.code === (order.payment_method ?? 'cash'))
          const paid = order.payment_status === 'paid'
          return (
            <section className="card p-4">
              <div className="flex items-center gap-3">
                <PaymentLogo method={pm ?? { code: 'cash', logo_url: null, name_en: 'Cash' }} className="size-11 shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold text-2">{t('paymentMethod')}</p>
                  <p className="truncate text-sm font-extrabold">{paymentName(pm, lang) || t('payCashHint')}</p>
                </div>
                <span className={cn('chip shrink-0', paid ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300')}>{paid ? t('paid') : t('unpaid')}</span>
              </div>
              {isAdmin && (
                <button disabled={!!busy} onClick={() => setPaid(!paid)} className="no-print btn btn-ghost mt-3 min-h-11 w-full text-sm">{busy === 'pay' ? <Spinner className="size-4" /> : paid ? t('markUnpaid') : t('markPaid')}</button>
              )}
            </section>
          )
        })()}

        {order.note && <section className="card p-4"><p className="label">{t('note')}</p><p className="whitespace-pre-line text-sm">{order.note}</p></section>}

        {/* delivered: the customer rates the products */}

        {/* printed invoice: faint logo watermark behind the page + contact note as the page footer (repeats on every page) */}
        <img src={assetUrl('brands/sanad-mark.png')} alt="" aria-hidden="true" className="invoice-watermark hidden print:block" />
        <footer className="invoice-footer hidden print:flex">
          <b>{t('invoiceNoteTitle')}:</b>
          <span>{t('invoiceNote')}</span>
          {SUPPORT_PHONES.map((p, i) => (
            <span key={p.e164} className="contents">
              {i > 0 && <span aria-hidden="true">·</span>}
              <bdi className="font-bold" dir="ltr">{`\u2066${p.display}\u2069`}</bdi>
            </span>
          ))}
        </footer>

        {/* admin status control */}
        {isAdmin && (
          <section className="no-print card p-4">
            <p className="label">{t('changeStatus')}</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[...ORDER_FLOW, 'cancelled' as const].map(s => (
                <button key={s} disabled={!!busy || order.status === s} onClick={() => setStatus(s)}
                  className={cn('btn py-3 text-sm', order.status === s ? 'btn-primary' : s === 'cancelled' ? 'btn-danger' : 'btn-ghost')}>
                  {busy === s && <Spinner className="size-4" />}{t(`status_${s}` as const)}
                </button>
              ))}
            </div>
          </section>
        )}

        <div className="no-print grid grid-cols-2 gap-2">
          <button onClick={whatsapp} className="btn col-span-2 min-h-14 bg-[#25D366] text-white"><MessageCircle className="size-5 shrink-0" /><span className="truncate">{isAdmin && order.user_id !== session?.user.id ? t('waToCustomer') : t('waMessageUs')}</span></button>
          <button disabled={busy === 'pdf' || !items} onClick={receipt} className="btn btn-ghost col-span-2">{busy === 'pdf' ? <Spinner className="size-4" /> : <FileDown className="size-5" />}{t('downloadReceipt')}</button>
          {order.user_id === session?.user.id && <button onClick={reorder} className="btn btn-ghost col-span-2"><RotateCcw className="size-5" />{t('reorder')}</button>}
          {order.user_id === session?.user.id && order.status === 'pending' && (
            <button disabled={!!busy} onClick={cancel} className="btn btn-danger col-span-2">{busy === 'cancel' && <Spinner className="size-4" />}{t('cancelOrder')}</button>
          )}
        </div>
      </div>
    </div>
  )
}
