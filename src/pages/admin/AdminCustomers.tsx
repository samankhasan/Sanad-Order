import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { AtSign, Ban, BadgeCheck, Gift, KeyRound, Lock, Mail, MapPin, Pencil, Phone, Search, ShieldCheck, Trash2, UserPlus, UserRound, Home as HomeIcon, Bike, Crown, Store } from 'lucide-react'
import { placeLabel } from '../../lib/iraq'
import { usePrefs } from '../../context/PrefsContext'
import PasswordMeter from '../../components/PasswordMeter'
import { PW_MIN, checkNewPassword, type PwIssue } from '../../lib/password'
import { useAuth } from '../../context/AuthContext'
import { useToast } from '../../context/ToastContext'
import { supabase } from '../../lib/supabase'
import { ErrorBox, Sheet, Skeleton, Spinner } from '../../components/ui'
import CitySelect from '../../components/CitySelect'
import { cn, dateTime } from '../../lib/format'
import { normalizePhone } from '../../lib/identity'
import type { Profile, Role } from '../../lib/types'
import MemberRewards from './MemberRewards'
import MemberStats from './MemberStats'

type Filter = 'all' | 'blocked' | 'staff' | 'wholesale'

async function account(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('account', { body })
  if (error || data?.error) throw new Error(error?.message || data.error)
  return data
}

function EditMember({ member, onClose, onSaved }: { member: Profile; onClose: () => void; onSaved: () => void }) {
  const { t } = usePrefs()
  const toast = useToast()
  const [f, setF] = useState({
    full_name: member.full_name ?? '', username: member.username ?? '', phone: member.phone ? `+${member.phone}` : '',
    city: member.city ?? '', address: member.address ?? '', email: ''
  })
  const [origEmail, setOrigEmail] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    account({ action: 'admin_get_user', user_id: member.id }).then(d => {
      const e = (d.email as string | null) ?? ''
      const shown = e.endsWith('@phone.sanadorder.app') ? '' : e
      setOrigEmail(shown); setF(s => ({ ...s, email: shown }))
    }).catch(() => setOrigEmail(''))
  }, [member.id])

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const username = f.username.trim().toLowerCase() || null
      if (username && username !== (member.username ?? '').toLowerCase()) {
        const { data: free } = await supabase.rpc('username_available', { p_username: username })
        if (!free) { toast(t('usernameTaken'), 'error'); return }
      }
      const { error } = await supabase.from('profiles').update({
        full_name: f.full_name.trim() || null,
        username,
        phone: f.phone.trim() ? normalizePhone(f.phone) : null,
        city: f.city || null,
        address: f.address.trim() || null
      }).eq('id', member.id)
      if (error) throw error
      const email = f.email.trim().toLowerCase()
      if (origEmail !== null && email && email !== origEmail) await account({ action: 'admin_set_email', user_id: member.id, email })
      toast(t('memberSaved')); onSaved(); onClose()
    } catch (err) {
      const m = (err as Error).message
      toast(/duplicate key|profiles_username/.test(m) ? t('usernameTaken') : m, 'error')
    } finally { setBusy(false) }
  }

  const icon = 'pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-2'
  return (
    <form onSubmit={save} className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-lg font-extrabold"><Pencil className="size-5" />{t('editMember')}</h2>
      <div className="relative"><UserRound className={icon} />
        <input required className="field ps-12" placeholder={t('fullName')} aria-label={t('fullName')} value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} /></div>
      <div className="relative"><AtSign className={icon} />
        <input dir="ltr" pattern="[a-z0-9._]{3,30}" maxLength={30} className="field px-12 text-start rtl:text-right" placeholder={t('username')} aria-label={t('username')}
          value={f.username} onChange={e => setF({ ...f, username: e.target.value.replace(/[^A-Za-z0-9._]/g, '').toLowerCase() })} autoCapitalize="none" spellCheck={false} /></div>
      <div className="relative"><Phone className={icon} />
        <input type="tel" dir="ltr" className="field px-12 text-start rtl:text-right" placeholder={t('phone')} aria-label={t('phone')} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
      <div>
        <div className="relative"><Mail className={icon} />
          <input type="email" dir="ltr" disabled={origEmail === null} className="field px-12 text-start rtl:text-right" placeholder={t('emailLogin')} aria-label={t('emailLogin')} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></div>
        {origEmail === null && <p className="mt-1 flex items-center gap-1.5 px-1 text-[11px] text-2"><Spinner className="size-3" />{t('emailLogin')}</p>}
      </div>
      <p className="label !mb-0 pt-1">{t('address')}</p>
      <CitySelect withIcon value={f.city} onChange={city => setF({ ...f, city })} />
      <div className="relative">
        <HomeIcon className="pointer-events-none absolute start-4 top-4 size-5 text-2" />
        <textarea rows={2} className="field resize-none ps-12" placeholder={t('fullAddress')} aria-label={t('fullAddress')} value={f.address} onChange={e => setF({ ...f, address: e.target.value })} />
      </div>
      <button disabled={busy} className="btn btn-primary min-h-14 w-full text-base">{busy && <Spinner />}{t('save')}</button>
    </form>
  )
}

function CreateMember({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const { t } = usePrefs()
  const { isAdmin } = useAuth()
  const toast = useToast()
  const [f, setF] = useState({ full_name: '', username: '', phone: '', email: '', password: '', city: '', address: '', role: 'customer' as Role })
  const [busy, setBusy] = useState(false)
  const [pwIssue, setPwIssue] = useState<PwIssue | null>(null)
  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    const bad = await checkNewPassword(f.password)
    if (bad) { setBusy(false); setPwIssue(bad); toast(t(bad), 'error'); return }
    try {
      const r = await account({ action: 'staff_create_user', ...f })
      // the account function gives staff roles; the driver role is set right after
      if (f.role === 'driver' && r?.user_id) { const { error } = await supabase.from('profiles').update({ role: 'driver' }).eq('id', r.user_id); if (error) throw error }
      toast(t('memberCreated')); onSaved(); onClose()
    } catch (err) {
      const m = (err as Error).message
      const map: Record<string, string> = { username_taken: t('usernameTaken'), phone_taken: t('alreadyRegistered'), already_registered: t('alreadyRegistered'), account_blocked: t('accountBlocked'), password_too_short: t('passwordShort'), password_weak: t('pwNeedsMix'), password_leaked: t('pwLeaked'), phone_or_email_required: t('phoneOrEmailRequired') }
      toast(map[m] ?? m, 'error')
    } finally { setBusy(false) }
  }
  const icon = 'pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-2'
  return (
    <form onSubmit={save} className="space-y-3 p-5">
      <h2 className="flex items-center gap-2 text-lg font-extrabold"><UserPlus className="size-5" />{t('addMember')}</h2>
      <div className="relative"><UserRound className={icon} />
        <input required className="field ps-12" placeholder={t('fullName')} aria-label={t('fullName')} value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} /></div>
      <div className="relative"><AtSign className={icon} />
        <input dir="ltr" pattern="[a-z0-9._]{3,30}" maxLength={30} className="field px-12 text-start rtl:text-right" placeholder={t('username')} aria-label={t('username')}
          value={f.username} onChange={e => setF({ ...f, username: e.target.value.replace(/[^A-Za-z0-9._]/g, '').toLowerCase() })} autoCapitalize="none" spellCheck={false} /></div>
      <div className="relative"><Phone className={icon} />
        <input required type="tel" dir="ltr" className="field px-12 text-start rtl:text-right" placeholder={t('phone')} aria-label={t('phone')} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} /></div>
      <div className="relative"><Mail className={icon} />
        <input type="email" dir="ltr" className="field px-12 text-start rtl:text-right" placeholder={`${t('email')} (${t('optional')})`} aria-label={t('email')} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></div>
      <div className="relative"><Lock className={icon} />
        <input required minLength={PW_MIN} dir="ltr" className="field px-12 text-start rtl:text-right" placeholder={t('password')} aria-label={t('password')} value={f.password} onChange={e => { setPwIssue(null); setF({ ...f, password: e.target.value }) }} autoComplete="new-password" /></div>
        <PasswordMeter value={f.password} issue={pwIssue} />
      <p className="label !mb-0 pt-1">{t('address')}</p>
      <CitySelect withIcon value={f.city} onChange={city => setF({ ...f, city })} />
      <div className="relative">
        <HomeIcon className="pointer-events-none absolute start-4 top-4 size-5 text-2" />
        <textarea rows={2} className="field resize-none ps-12" placeholder={t('fullAddress')} aria-label={t('fullAddress')} value={f.address} onChange={e => setF({ ...f, address: e.target.value })} />
      </div>
      {isAdmin && (
        <div>
          <p className="label">{t('role')}</p>
          <RolePicker value={f.role} onChange={role => setF({ ...f, role })} />
        </div>
      )}
      <button disabled={busy} className="btn btn-primary min-h-14 w-full text-base">{busy && <Spinner />}{t('addMember')}</button>
    </form>
  )
}

const ROLES: Role[] = ['customer', 'driver', 'operator', 'admin']
function RolePicker({ value, onChange, disabled }: { value: Role; onChange: (r: Role) => void; disabled?: boolean }) {
  const { t } = usePrefs()
  return (
    <div className="grid grid-cols-4 gap-1 rounded-2xl surface-2 p-1">
      {ROLES.map(r => (
        <button type="button" key={r} disabled={disabled} onClick={() => onChange(r)}
          className={cn('min-h-11 rounded-xl px-2 text-xs font-bold transition disabled:opacity-50', value === r ? 'surface shadow' : 'text-2')}>{t(`role_${r}` as const)}</button>
      ))}
    </div>
  )
}

export default function AdminCustomers() {
  const { t, lang } = usePrefs()
  const { session, isAdmin } = useAuth()
  const toast = useToast()
  const [creating, setCreating] = useState(false)
  const [rewarding, setRewarding] = useState<Profile | null>(null)
  const [rows, setRows] = useState<Profile[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [sort, setSort] = useState<'az' | 'new'>('az')
  const [highlight, setHighlight] = useState<string | null>(null)
  const [editing, setEditing] = useState<Profile | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase.from('profiles').select('*').order('created_at', { ascending: false })
    if (error) setError(error.message); else setRows(data as Profile[])
  }
  useEffect(() => { load() }, [])

  async function run(p: Profile, fn: () => Promise<unknown>) {
    setBusy(p.id)
    try { await fn(); toast(t('saved')); await load() }
    catch (e) { const m = (e as Error).message; toast(m === 'remove_admin_first' ? t('removeAdminFirst') : /owner_protected/.test(m) ? t('ownerProtected') : m, 'error') }
    finally { setBusy(null) }
  }

  function setRole(p: Profile, role: Role) {
    if (role === p.role || !confirm(`${p.full_name ?? ''}\n${t('role')}: ${t(`role_${role}` as const)}?`)) return
    run(p, async () => { const { error } = await supabase.from('profiles').update({ role }).eq('id', p.id); if (error) throw error })
  }
  function toggleWholesale(p: Profile) {
    const on = p.price_tier !== 'wholesale'
    if (!confirm(`${p.full_name ?? ''}\n${on ? t('wsMakeConfirm') : t('wsRemoveConfirm')}`)) return
    run(p, async () => { const { error } = await supabase.from('profiles').update({ price_tier: on ? 'wholesale' : 'retail' }).eq('id', p.id); if (error) throw error })
  }
  function resetPassword(p: Profile) {
    const pw = prompt(`${p.full_name ?? ''}\n${t('newPasswordPrompt')}`)
    if (!pw) return
    run(p, async () => {
      const bad = await checkNewPassword(pw)
      if (bad) throw new Error(t(bad))
      await account({ action: 'admin_set_password', user_id: p.id, password: pw })
    })
  }
  function toggleBlock(p: Profile) {
    const blocked = !p.blocked_at
    if (!confirm(`${p.full_name ?? ''}\n${blocked ? t('blockConfirm') : t('unblockConfirm')}`)) return
    run(p, () => account({ action: 'admin_block', user_id: p.id, blocked }))
  }
  function remove(p: Profile) {
    if (!confirm(`${p.full_name ?? ''}\n${t('deleteMemberConfirm')}`)) return
    run(p, () => account({ action: 'admin_delete_user', user_id: p.id }))
  }

  const counts = useMemo(() => ({
    all: rows?.length ?? 0,
    blocked: rows?.filter(p => p.blocked_at).length ?? 0,
    staff: rows?.filter(p => p.role !== 'customer').length ?? 0,
    wholesale: rows?.filter(p => p.price_tier === 'wholesale').length ?? 0
  }), [rows])

  const list = useMemo(() => {
    const s = q.trim().toLowerCase()
    return (rows ?? [])
      .filter(p => filter === 'all' || (filter === 'blocked' ? !!p.blocked_at : filter === 'wholesale' ? p.price_tier === 'wholesale' : p.role !== 'customer'))
      .filter(p => !s || [p.full_name, p.username, p.phone, p.city, p.address, placeLabel(p.city, lang)].some(v => v?.toLowerCase().includes(s)))
      .sort(sort === 'az'
        // A → Z by name (Kurdish/Arabic letters sorted in their own alphabet, Latin A–Z)
        ? (a, b) => (a.full_name || a.username || '').trim().localeCompare((b.full_name || b.username || '').trim(), [lang === 'ku' ? 'ckb' : lang, 'ar', 'en'], { sensitivity: 'base', numeric: true })
        : (a, b) => b.created_at.localeCompare(a.created_at))
  }, [rows, q, filter, lang, sort])

  const actionCls = 'flex min-h-11 items-center gap-1.5 rounded-xl px-2.5 text-xs font-bold active:bg-[var(--surface-2)] disabled:opacity-40'

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-2" />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder={t('searchPlaceholder')} className="field ps-12" />
        </div>
        <button onClick={() => setCreating(true)} className="btn btn-primary shrink-0"><UserPlus className="size-5" /><span className="hidden sm:inline">{t('addMember')}</span></button>
      </div>
      {rows && <MemberStats rows={rows} onOpen={p => { setQ(''); setFilter('all'); setHighlight(p.id); setTimeout(() => document.getElementById(`m-${p.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50) }} />}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
        <div className="flex shrink-0 gap-1 rounded-2xl surface-2 p-1">
          {([['az', 'A–Z'], ['new', t('sortNewest')]] as const).map(([k, label]) => (
            <button key={k} onClick={() => setSort(k)} className={cn('min-h-9 rounded-xl px-3 text-xs font-bold transition', sort === k ? 'surface shadow' : 'text-2')}>{label}</button>
          ))}
        </div>
        {([['all', t('allMembers')], ['wholesale', t('wsShops')], ['blocked', t('blocked')], ['staff', t('staff')]] as [Filter, string][]).map(([k, label]) => (
          <button key={k} onClick={() => setFilter(k)} className={cn('filter-chip', filter === k && '!border-transparent !bg-[var(--primary)] !text-[var(--on-primary)]')}>
            {label} <span className="opacity-70" dir="ltr">{counts[k]}</span>
          </button>
        ))}
      </div>
      {error && <ErrorBox message={error} onRetry={load} />}
      {!rows && <Skeleton className="h-96 rounded-3xl" />}
      <div className="grid gap-3 sm:grid-cols-2">
        {list.map((p, idx) => {
          const self = p.id === session?.user.id
          const isBlocked = !!p.blocked_at
          return (
            <div key={p.id} id={`m-${p.id}`} className={cn('card p-4 transition', isBlocked && 'ring-2 ring-rose-500/40', highlight === p.id && 'ring-2 ring-[var(--color-brand)]')}>
              <div className="flex items-start gap-3">
                <span className="mt-3 w-7 shrink-0 text-center text-xs font-black text-2" dir="ltr">{idx + 1}</span>
                <div className={cn('grid size-12 shrink-0 place-items-center overflow-hidden rounded-2xl text-lg font-black', isBlocked ? 'bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400' : 'surface-2')}>
                  {isBlocked ? <Ban className="size-6" /> : p.avatar_url ? <img src={p.avatar_url} alt="" className="size-full object-cover" /> : (p.full_name || '?').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate font-extrabold">
                    <span className="truncate">{p.full_name || '—'}</span>
                    {p.is_owner ? <span className="chip shrink-0 bg-gradient-to-r from-amber-400 to-yellow-500 !py-0.5 text-[11px] font-black text-amber-950"><Crown className="size-3" />{t('role_owner')}</span>
                      : p.role === 'admin' && <ShieldCheck className="size-4 shrink-0 text-emerald-600" />}
                    {p.role === 'driver' && <span className="chip shrink-0 bg-blue-100 !py-0.5 text-[11px] text-blue-700 dark:bg-blue-950 dark:text-blue-300"><Bike className="size-3" />{t('role_driver')}</span>}
                    {p.role === 'operator' && <span className="chip shrink-0 bg-sky-100 !py-0.5 text-[11px] text-sky-700 dark:bg-sky-950 dark:text-sky-300"><BadgeCheck className="size-3" />{t('role_operator')}</span>}
                    {p.price_tier === 'wholesale' && <span className="chip shrink-0 bg-emerald-100 !py-0.5 text-[11px] text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"><Store className="size-3" />{t('wsShop')}</span>}
                    {isBlocked && <span className="chip shrink-0 bg-rose-100 !py-0.5 text-[11px] text-rose-700 dark:bg-rose-950 dark:text-rose-300">{t('blocked')}</span>}
                  </p>
                  <p className="text-xs text-2">{dateTime(p.created_at, lang)}</p>
                </div>
                {busy === p.id && <Spinner />}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {p.username && <span className="chip surface-2" dir="ltr"><AtSign className="size-3.5" />{p.username}</span>}
                {p.phone && <a href={`tel:+${p.phone}`} className="chip min-h-9 surface-2" dir="ltr"><Phone className="size-3.5" />+{p.phone}</a>}
              </div>
              {(p.city || p.address) && (
                <p className="mt-2 flex items-start gap-1.5 text-xs text-2"><MapPin className="mt-0.5 size-3.5 shrink-0" /><span><b>{placeLabel(p.city, lang)}</b>{p.address && ` — ${p.address}`}</span></p>
              )}
              {/* the owner (CEO) can only be changed by the owner; other admins see a note instead of the tools */}
              {isAdmin && p.is_owner && !self && <p className="mt-2 flex items-center gap-1.5 border-t border-theme pt-2 text-[11px] font-semibold text-2"><Lock className="size-3.5" />{t('ownerProtected')}</p>}
              {isAdmin && (!p.is_owner || self) && (
                <div className="mt-2 flex flex-wrap gap-0.5 border-t border-theme pt-2">
                  <button onClick={() => setEditing(p)} className={cn(actionCls, 'text-brand')}><Pencil className="size-4" />{t('edit')}</button>
                  <button onClick={() => setRewarding(p)} className={cn(actionCls, 'text-amber-600')}><Gift className="size-4" />{t('rewards')}</button>
                  {p.role === 'customer' && <button disabled={!!busy} onClick={() => toggleWholesale(p)} className={cn(actionCls, 'text-emerald-600')}><Store className="size-4" />{p.price_tier === 'wholesale' ? t('wsRemove') : t('wsMake')}</button>}
                  {!self && <>
                    <button disabled={!!busy} onClick={() => resetPassword(p)} className={cn(actionCls, 'text-2')}><KeyRound className="size-4" />{t('resetPassword')}</button>
                    {p.role === 'customer' && <button disabled={!!busy} onClick={() => toggleBlock(p)} className={cn(actionCls, isBlocked ? 'text-emerald-600' : 'text-amber-600')}><Ban className="size-4" />{isBlocked ? t('unblock') : t('block')}</button>}
                    {p.role === 'customer' && <button disabled={!!busy} onClick={() => remove(p)} className={cn(actionCls, 'text-rose-600')}><Trash2 className="size-4" />{t('deleteMember')}</button>}
                  </>}
                </div>
              )}
              {isAdmin && !self && !isBlocked && !p.is_owner && (
                <div className="mt-2"><RolePicker value={p.role} disabled={!!busy} onChange={r => setRole(p, r)} /></div>
              )}
            </div>
          )
        })}
      </div>
      <Sheet open={!!rewarding} onClose={() => setRewarding(null)}>
        {rewarding && <MemberRewards member={rewarding} />}
      </Sheet>
      <Sheet open={creating} onClose={() => setCreating(false)}>
        {creating && <CreateMember onClose={() => setCreating(false)} onSaved={load} />}
      </Sheet>
      <Sheet open={!!editing} onClose={() => setEditing(null)}>
        {editing && <EditMember member={editing} onClose={() => setEditing(null)} onSaved={load} />}
      </Sheet>
    </div>
  )
}
