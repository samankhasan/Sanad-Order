import { useEffect, useState, type FormEvent } from 'react'
import { AtSign, Download, Eye, EyeOff, Gift, Globe, Home, Layers, Lock, LogIn, Mail, PackageCheck, Phone, ShieldCheck, Truck, UserPlus, UserRound } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { usePrefs } from '../context/PrefsContext'
import { useToast } from '../context/ToastContext'
import { Spinner } from '../components/ui'
import CitySelect from '../components/CitySelect'
import PasswordMeter from '../components/PasswordMeter'
import { PW_MIN, checkNewPassword, type PwIssue } from '../lib/password'
import GoogleButton from '../components/GoogleButton'
import { assetUrl, cn } from '../lib/format'
import { LANGS } from '../lib/i18n'
import { isEmail, normalizePhone } from '../lib/identity'
import { ANDROID_APK_URL, isNativeApp } from '../lib/native'

const SITE_URL = 'https://samankhasan.github.io/Sanad-Order/'
const empty = { id: '', password: '', full_name: '', username: '', email: '', phone: '', city: '', address: '' }
const LAST_LOGIN = 'so.lastLogin'

/** Ask the browser / phone password manager to save the login (Chrome & Android support this). */
async function savePassword(id: string, password: string, name?: string) {
  try { localStorage.setItem(LAST_LOGIN, id) } catch { /* ignore */ }
  try {
    const PC = (window as unknown as { PasswordCredential?: new (d: { id: string; password: string; name?: string }) => Credential }).PasswordCredential
    if (PC && navigator.credentials?.store) await navigator.credentials.store(new PC({ id, password, name }))
  } catch { /* not supported — the browser's own save prompt still works */ }
}

export default function Login() {
  const { t } = usePrefs()
  const toast = useToast()
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [busy, setBusy] = useState(false)
  const [pwIssue, setPwIssue] = useState<PwIssue | null>(null)
  const [show, setShow] = useState(false)
  const [f, setF] = useState(() => {
    let id = ''
    try { id = localStorage.getItem(LAST_LOGIN) ?? '' } catch { /* ignore */ }
    return { ...empty, id }
  })

  // an error coming back from Google (or an expired link) is shown clearly
  useEffect(() => {
    try {
      const err = sessionStorage.getItem('so.authError')
      if (err) { sessionStorage.removeItem('so.authError'); toast(/provider is not enabled/i.test(err) ? t('googleNotReady') : /banned|account_blocked|database error saving new user/i.test(err) ? t('accountBlocked') : err, 'error') }
    } catch { /* ignore */ }
  }, [toast, t])

  // offer a saved password (Chrome / Android) to fill the form
  useEffect(() => {
    const nav = navigator as Navigator & { credentials?: { get?: (o: unknown) => Promise<Credential | null> } }
    if (!('PasswordCredential' in window) || !nav.credentials?.get) return
    nav.credentials.get({ password: true, mediation: 'optional' }).then(c => {
      const pc = c as (Credential & { password?: string }) | null
      if (pc?.id && pc.password) setF(s => ({ ...s, id: pc.id, password: pc.password! }))
    }).catch(() => {})
  }, [])
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value })

  function niceError(msg: string) {
    if (/banned|account_blocked|database error saving new user/i.test(msg)) return t('accountBlocked')
    if (/invalid login credentials/i.test(msg)) return t('invalidLogin')
    if (/already registered|already exists|duplicate key/i.test(msg)) return t('alreadyRegistered')
    return msg
  }

  /** username / e-mail / phone → the account's e-mail */
  async function resolveEmail(identifier: string) {
    if (isEmail(identifier)) return identifier.trim().toLowerCase()
    const { data, error } = await supabase.rpc('login_email', { p_identifier: identifier.trim() })
    if (error) throw error
    return (data as string | null) ?? null
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      if (mode === 'in') {
        const email = await resolveEmail(f.id)
        if (!email) throw new Error('Invalid login credentials')
        const { error } = await supabase.auth.signInWithPassword({ email, password: f.password })
        if (error) throw error
        await savePassword(f.id.trim(), f.password)
      } else {
        const issue = await checkNewPassword(f.password)
        if (issue) { setPwIssue(issue); toast(t(issue), 'error'); return }
        const username = f.username.trim().toLowerCase()
        const { data: free } = await supabase.rpc('username_available', { p_username: username })
        if (!free) { toast(t('usernameTaken'), 'error'); return }
        const email = f.email.trim().toLowerCase()
        const { data, error } = await supabase.auth.signUp({
          email, password: f.password,
          options: { data: { full_name: f.full_name.trim(), username, phone: normalizePhone(f.phone), city: f.city, address: f.address.trim() } }
        })
        if (error) throw error
        if (!data.session) {
          const r = await supabase.auth.signInWithPassword({ email, password: f.password })
          if (r.error) throw r.error
        }
        await savePassword(username, f.password, f.full_name.trim())
      }
    } catch (err) {
      toast(niceError((err as Error).message), 'error')
    } finally { setBusy(false) }
  }

  async function forgot() {
    if (!f.id.trim()) { toast(t('enterLoginFirst'), 'error'); return }
    setBusy(true)
    try {
      const email = await resolveEmail(f.id)
      if (!email || email.endsWith('@phone.sanadorder.app')) { toast(t('forgotPhone'), 'error'); return }
      const redirectTo = isNativeApp ? SITE_URL : window.location.origin + window.location.pathname
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo })
      toast(error ? error.message : t('resetSent'), error ? 'error' : 'success')
    } finally { setBusy(false) }
  }

  const iconCls = 'pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-2'
  const ltrField = 'field h-[52px] px-12 text-start rtl:text-right'
  const brands = [
    { src: 'brands/adan.webp', name: 'Adan' }, { src: 'brands/fab.webp', name: 'FAB' },
    { src: 'brands/riyadh.png', name: 'Riyadh Paints' }, { src: 'brands/tools.svg', name: 'Tools' }
  ]
  const feats = [
    { icon: Layers, text: t('authFeat1') }, { icon: PackageCheck, text: t('authFeat2') },
    { icon: Truck, text: t('authFeat3') }, { icon: Gift, text: t('authFeat4') }
  ]
  return (
    <div className="min-h-dvh bg-[var(--bg)] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      {/* ===== Brand panel (large screens) ===== */}
      <aside className="relative hidden overflow-hidden bg-ink text-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:justify-between lg:gap-8 lg:p-10 xl:p-14">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-1.5 sanad-stripe" />
        <div className="pointer-events-none absolute -bottom-40 -end-40 size-[520px] rounded-full bg-[radial-gradient(closest-side,rgba(2,132,214,.35),transparent)]" />
        <img src={assetUrl('brands/sanad-mark.png')} alt="" aria-hidden className="pointer-events-none absolute -bottom-24 -start-24 w-[420px] opacity-[0.06]" />

        <div className="relative flex items-center gap-3">
          <span className="grid size-14 place-items-center rounded-2xl bg-white p-2 shadow-lg"><img src={assetUrl('brands/sanad-mark.png')} alt="" className="size-full object-contain" /></span>
          <div>
            <p className="text-xl font-black tracking-tight">Sanad Order</p>
            <p className="text-xs font-semibold text-white/60">Sanad Company</p>
          </div>
        </div>

        <div className="relative max-w-lg">
          <h2 className="text-[32px] font-black leading-[1.3] xl:text-[42px] xl:leading-[1.25] [@media(max-height:820px)]:text-[30px]">{t('heroTitle')}</h2>
          <p className="mt-3 text-base text-white/70 xl:text-lg">{t('tagline')}</p>
          <ul className="mt-8 space-y-3 [@media(max-height:820px)]:mt-6 [@media(max-height:820px)]:space-y-2">
            {feats.map(({ icon: I, text }) => (
              <li key={text} className="flex items-center gap-3.5">
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15"><I className="size-5" /></span>
                <span className="text-[15px] font-semibold text-white/90">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="relative space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            {brands.map(b => (
              <span key={b.name} className="flex h-14 w-24 items-center justify-center overflow-hidden rounded-2xl bg-white p-2.5 shadow-md"><img src={assetUrl(b.src)} alt={b.name} className="h-full w-full object-contain" /></span>
            ))}
          </div>
          {!isNativeApp && (
            <a href={ANDROID_APK_URL} className="inline-flex min-h-12 items-center gap-2.5 rounded-2xl bg-white/10 px-5 text-sm font-bold ring-1 ring-white/15 transition hover:bg-white/15">
              <Download className="size-5" />{t('getAndroidApp')}
            </a>
          )}
        </div>
      </aside>

      {/* ===== Form side ===== */}
      <main className="flex min-h-dvh flex-col">
        {/* phones & tablets: compact brand header */}
        <header className="relative overflow-hidden bg-ink px-g pb-12 pt-[calc(var(--sat)+12px)] text-white lg:hidden">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-1 sanad-stripe" />
          <div className="pointer-events-none absolute -end-20 -top-24 size-72 rounded-full bg-[radial-gradient(closest-side,rgba(2,132,214,.35),transparent)]" />
          <div className="relative mx-auto flex max-w-md items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white p-1.5 shadow-lg"><img src={assetUrl('brands/sanad-mark.png')} alt="Sanad" className="size-full object-contain" /></span>
              <div className="min-w-0">
                <p className="truncate text-lg font-black leading-tight">Sanad Order</p>
                <p className="truncate text-xs text-white/65">{t('tagline')}</p>
              </div>
            </div>
            <LangSwitch dark />
          </div>
        </header>

        <div className="relative -mt-7 flex flex-1 flex-col rounded-t-[28px] bg-[var(--bg)] px-g pb-[calc(var(--sab)+20px)] pt-7 lg:mt-0 lg:rounded-none lg:px-10 lg:pt-8">
          <div className="mx-auto hidden w-full max-w-[440px] justify-end lg:flex"><LangSwitch /></div>

          <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col md:justify-center">
            <div className="rise">
              <h1 className="text-[26px] font-black leading-tight tracking-tight sm:text-3xl">{mode === 'in' ? t('authWelcome') : t('authJoin')}</h1>
              <p className="mt-1.5 text-sm leading-6 text-2">{mode === 'in' ? t('authWelcomeHint') : t('authJoinHint')}</p>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-1 rounded-2xl surface-2 p-1" role="tablist" aria-label={t('signIn')}>
              {(['in', 'up'] as const).map(m => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setPwIssue(null) }}
                  className={cn('min-h-11 rounded-xl text-sm font-bold transition', mode === m ? 'surface shadow-sm' : 'text-2 hover:text-[var(--text)]')}>
                  {m === 'in' ? t('signIn') : t('signUp')}
                </button>
              ))}
            </div>

            <div className="mt-5"><GoogleButton /></div>

            <form onSubmit={submit} method="post" action="#" autoComplete="on" className="space-y-4">
              {mode === 'in' ? (
                <Field label={t('loginId')}>
                  <span className="relative block">
                    <UserRound className={iconCls} />
                    <input required dir="ltr" className={ltrField} placeholder="aram · 0750 123 4567" aria-label={t('loginId')}
                      id="username" name="username" value={f.id} onChange={set('id')} autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
                  </span>
                </Field>
              ) : (
                <>
                  <Field label={t('fullName')}>
                    <span className="relative block">
                      <UserRound className={iconCls} />
                      <input required className="field h-[52px] ps-12" aria-label={t('fullName')} value={f.full_name} onChange={set('full_name')} autoComplete="name" />
                    </span>
                  </Field>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field label={t('username')} hint={t('usernameHint')}>
                      <span className="relative block">
                        <AtSign className={iconCls} />
                        <input required dir="ltr" className={ltrField} aria-label={t('username')} pattern="[A-Za-z0-9._]{3,30}"
                          value={f.username} onChange={e => setF({ ...f, username: e.target.value.replace(/[^A-Za-z0-9._]/g, '').toLowerCase() })}
                          id="new-username" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={30} />
                      </span>
                    </Field>
                    <Field label={t('phone')} hint={t('phoneHint')}>
                      <span className="relative block">
                        <Phone className={iconCls} />
                        <input required type="tel" dir="ltr" className={ltrField} aria-label={t('phone')}
                          value={f.phone} onChange={set('phone')} autoComplete="tel" inputMode="tel" />
                      </span>
                    </Field>
                  </div>
                  <Field label={t('email')} hint={t('emailHint')}>
                    <span className="relative block">
                      <Mail className={iconCls} />
                      <input required type="email" dir="ltr" className={ltrField} aria-label={t('emailRecovery')}
                        value={f.email} onChange={set('email')} autoComplete="email" autoCapitalize="none" />
                    </span>
                  </Field>
                </>
              )}

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor={mode === 'in' ? 'current-password' : 'new-password'} className="text-[13px] font-bold">{t('password')}</label>
                  {mode === 'in' && <button type="button" disabled={busy} onClick={forgot} className="text-[13px] font-bold text-brand hover:underline">{t('forgot')}</button>}
                </div>
                <span className="relative block">
                  <Lock className={iconCls} />
                  <input required minLength={mode === 'up' ? PW_MIN : 6} type={show ? 'text' : 'password'} dir="ltr" className={ltrField}
                    aria-label={t('password')} id={mode === 'in' ? 'current-password' : 'new-password'} name="password"
                    value={f.password} onChange={e => { setPwIssue(null); set('password')(e) }} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
                  <button type="button" aria-label={show ? 'hide password' : 'show password'} onClick={() => setShow(!show)} className="absolute inset-y-0 end-0 grid w-12 place-items-center text-2 hover:text-[var(--text)]">
                    {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                  </button>
                </span>
                {mode === 'up' && <div className="mt-2"><PasswordMeter value={f.password} issue={pwIssue} /></div>}
              </div>

              {mode === 'up' && (
                <fieldset className="space-y-3 rounded-2xl border border-theme p-4">
                  <legend className="px-1 text-[13px] font-bold">{t('address')}</legend>
                  <CitySelect required withIcon value={f.city} onChange={city => setF({ ...f, city })} />
                  {f.city && (
                    <span className="relative block">
                      <Home className="pointer-events-none absolute start-4 top-4 size-5 text-2" />
                      <textarea required rows={2} className="field resize-none ps-12" placeholder={t('fullAddress')} aria-label={t('fullAddress')}
                        value={f.address} onChange={set('address')} autoComplete="street-address" />
                    </span>
                  )}
                </fieldset>
              )}

              <button disabled={busy} className="btn btn-primary min-h-[54px] w-full text-base shadow-lg shadow-black/10">
                {busy ? <Spinner /> : mode === 'in' ? <LogIn className="size-5 rtl:-scale-x-100" /> : <UserPlus className="size-5" />}
                {mode === 'in' ? t('signIn') : t('signUp')}
              </button>
              {mode === 'in' && <p className="flex items-center justify-center gap-1.5 text-center text-xs font-semibold text-2"><ShieldCheck className="size-4 shrink-0 text-emerald-600" />{t('staySignedIn')}</p>}
            </form>

            <p className="mt-6 text-center text-sm text-2">
              {mode === 'in' ? t('authNoAccount') : t('authHasAccount')}{' '}
              <button type="button" onClick={() => { setMode(mode === 'in' ? 'up' : 'in'); setPwIssue(null); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className="font-extrabold text-brand hover:underline">
                {mode === 'in' ? t('signUp') : t('signIn')}
              </button>
            </p>

            {!isNativeApp && (
              <a href={ANDROID_APK_URL} className="mt-5 flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-theme surface text-sm font-bold transition hover:bg-[var(--surface-2)] lg:hidden">
                <Download className="size-5 text-s-green" />{t('getAndroidApp')}
              </a>
            )}
          </div>

          <footer className="mx-auto mt-8 w-full max-w-[440px] text-center text-xs leading-6 text-2">
            <a href="./privacy.html" target="_blank" rel="noreferrer" className="hover:underline">{t('privacy')}</a>
            <span className="mx-2">·</span>
            <a href="./terms.html" target="_blank" rel="noreferrer" className="hover:underline">{t('termsTitle')}</a>
            <br />
            <span dir="ltr">© 2026 Sanad Company · Created by <a href="https://wa.me/9647508418593" target="_blank" rel="noreferrer" className="font-extrabold text-[#25D366]">Saman</a></span>
          </footer>
        </div>
      </main>
    </div>
  )
}

/** Label above the input + optional hint below (defined outside the page so inputs keep focus while typing) */
function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[13px] font-bold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-2">{hint}</span>}
    </label>
  )
}

/** Kurdish · Arabic · English switch (one tap, always visible) */
function LangSwitch({ dark }: { dark?: boolean }) {
  const { lang, setLang } = usePrefs()
  return (
    <div className={cn('flex shrink-0 items-center gap-0.5 rounded-xl p-1 text-xs font-bold', dark ? 'bg-white/10 ring-1 ring-white/15' : 'surface-2')} role="group" aria-label="Language">
      <Globe className={cn('mx-1 size-4', dark ? 'text-white/70' : 'text-2')} />
      {LANGS.map(l => (
        <button key={l.code} type="button" onClick={() => setLang(l.code)} aria-pressed={lang === l.code} lang={l.code}
          className={cn('min-h-9 rounded-lg px-2.5 transition', lang === l.code ? (dark ? 'bg-white text-ink' : 'surface shadow-sm') : (dark ? 'text-white/75 hover:text-white' : 'text-2 hover:text-[var(--text)]'))}>
          {l.code === 'ku' ? 'کوردی' : l.code === 'ar' ? 'عربي' : 'EN'}
        </button>
      ))}
    </div>
  )
}
