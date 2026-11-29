// Sanad Order — account management
//   { action: "delete_me" }                                  any signed-in user: permanently deletes own account (Google Play requirement)
//   { action: "admin_set_password", user_id, password }      admin only: reset a customer's password (phone accounts have no e-mail)
//   { action: "admin_get_user", user_id }                    admin only: the member's sign-in e-mail
//   { action: "admin_set_email", user_id, email }            admin only: change the member's sign-in e-mail
//   { action: "admin_block", user_id, blocked }              admin only: block / unblock (auth ban + profiles.blocked_at + devices/IPs/phone/e-mail)
//   { action: "admin_delete_user", user_id }                 admin only: permanently delete a member (orders cascade)
//   Owner (CEO) account: no admin_* action may target it, and it cannot delete itself.
//   { action: "staff_create_user", full_name, username, phone, email?, password, city, address, role? }
//                                                            admin or operator: create a member (only admins may give a staff role)
import { createClient } from 'npm:@supabase/supabase-js@2.49.4'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}
const json = (d: unknown, status = 200) =>
  new Response(JSON.stringify(d), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// New passwords: at least 8 characters, letters + numbers, and not found in a known data breach
// (Have I Been Pwned range API — only the first 5 hex chars of the SHA-1 hash are sent).
async function passwordProblem(pw: string): Promise<string | null> {
  if (pw.length < 8) return 'password_too_short'
  if (!/[a-z\u0600-\u06FF]/i.test(pw) || !/[0-9\u0660-\u0669\u06F0-\u06F9]/.test(pw)) return 'password_weak'
  try {
    const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(pw))
    const hex = [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase()
    const res = await fetch(`https://api.pwnedpasswords.com/range/${hex.slice(0, 5)}`, { headers: { 'Add-Padding': 'true' }, signal: AbortSignal.timeout(5000) })
    if (res.ok && (await res.text()).split('\n').some(l => { const [h, n] = l.trim().split(':'); return h === hex.slice(5) && Number(n) > 0 })) return 'password_leaked'
  } catch { /* service unreachable → rules above still apply */ }
  return null
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: u, error: ue } = await admin.auth.getUser(jwt)
    if (ue || !u.user) return json({ error: 'unauthorized' }, 401)
    const body = await req.json()

    if (body.action === 'delete_me') {
      // the owner (CEO) account cannot be deleted from the app
      const { data: self } = await admin.from('profiles').select('is_owner').eq('id', u.user.id).single()
      if (self?.is_owner) return json({ error: 'owner_protected' }, 403)
      const { error } = await admin.auth.admin.deleteUser(u.user.id) // profile, orders, tokens cascade
      if (error) throw error
      return json({ ok: true })
    }

    const { data: me } = await admin.from('profiles').select('role, blocked_at').eq('id', u.user.id).single()
    if (String(body.action).startsWith('admin_') && (me?.role !== 'admin' || me?.blocked_at)) return json({ error: 'forbidden' }, 403)
    if (String(body.action).startsWith('staff_') && (!['admin', 'operator'].includes(me?.role ?? '') || me?.blocked_at)) return json({ error: 'forbidden' }, 403)

    if (body.action === 'staff_create_user') {
      const role = me?.role === 'admin' && ['customer', 'driver', 'operator', 'admin'].includes(body.role) ? String(body.role) : 'customer'
      const username = String(body.username ?? '').trim().toLowerCase()
      const password = String(body.password ?? '')
      const fullName = String(body.full_name ?? '').trim()
      if (!fullName) return json({ error: 'name_required' }, 400)
      const pwBad = await passwordProblem(password); if (pwBad) return json({ error: pwBad }, 400)
      if (username) {
        const { data: free } = await admin.rpc('username_available', { p_username: username })
        if (!free) return json({ error: 'username_taken' }, 400)
      }
      const { data: phone } = await admin.rpc('normalize_phone', { p: String(body.phone ?? '') })
      let email = String(body.email ?? '').trim().toLowerCase()
      if (!email) {
        if (!phone) return json({ error: 'phone_or_email_required' }, 400)
        const { data: taken } = await admin.from('profiles').select('id').eq('phone', phone).limit(1)
        if (taken?.length) return json({ error: 'phone_taken' }, 400)
        email = `${phone}@phone.sanadorder.app`
      } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'invalid_email' }, 400)
      const { data: created, error } = await admin.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { full_name: fullName, username: username || null, phone: phone || null, city: String(body.city ?? '') || null, address: String(body.address ?? '').trim() || null }
      })
      if (error) return json({ error: /already/i.test(error.message) ? 'already_registered' : /database error/i.test(error.message) ? 'account_blocked' : error.message }, 400)
      if (role !== 'customer') await admin.from('profiles').update({ role }).eq('id', created.user.id)
      await admin.from('audit_log').insert({ actor: u.user.id, action: 'create_member', entity: 'member', entity_id: created.user.id, label: fullName, changes: role !== 'customer' ? { role: [null, role] } : null })
      return json({ ok: true, user_id: created.user.id })
    }
    const target = String(body.user_id ?? '')
    // the owner (CEO): no other admin may read, change, block or delete this account
    if (target && target !== u.user.id && String(body.action).startsWith('admin_')) {
      const { data: t } = await admin.from('profiles').select('is_owner').eq('id', target).single()
      if (t?.is_owner) return json({ error: 'owner_protected' }, 403)
    }
    // activity log for admin actions done here (they bypass the database triggers, which only see the signed-in user)
    const audit = async (action: string, entity_id: string, label?: string | null) => {
      const name = label ?? (await admin.from('profiles').select('full_name').eq('id', entity_id).single()).data?.full_name ?? null
      await admin.from('audit_log').insert({ actor: u.user!.id, action, entity: 'member', entity_id, label: name })
    }
    // block / delete: never yourself, never another admin (remove the admin role first)
    async function guardTarget() {
      if (!target || target === u.user!.id) return 'not_allowed_on_self'
      const { data: p } = await admin.from('profiles').select('role').eq('id', target).single()
      if (!p) return 'not_found'
      if (p.role !== 'customer') return 'remove_admin_first'
      return null
    }

    if (body.action === 'admin_get_user') {
      const { data, error } = await admin.auth.admin.getUserById(target)
      if (error) throw error
      return json({ email: data.user.email ?? null, banned_until: (data.user as { banned_until?: string }).banned_until ?? null, last_sign_in_at: data.user.last_sign_in_at ?? null })
    }

    if (body.action === 'admin_set_email') {
      const email = String(body.email ?? '').trim().toLowerCase()
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'invalid_email' }, 400)
      const { error } = await admin.auth.admin.updateUserById(target, { email, email_confirm: true })
      if (error) throw error
      await audit('set_email', target)
      return json({ ok: true })
    }

    if (body.action === 'admin_block') {
      const bad = await guardTarget(); if (bad) return json({ error: bad }, 400)
      const blocked = !!body.blocked
      const { error } = await admin.auth.admin.updateUserById(target, { ban_duration: blocked ? '876000h' : 'none' })
      if (error) throw error
      const { error: pe } = await admin.from('profiles').update({ blocked_at: blocked ? new Date().toISOString() : null }).eq('id', target)
      if (pe) throw pe
      // also block the person's devices, recent IPs, phone and e-mail so they cannot come back under a new account
      const { error: be } = await admin.rpc('set_member_block', { p_user: target, p_blocked: blocked })
      if (be) throw be
      if (blocked) await admin.from('push_tokens').delete().eq('user_id', target)
      await audit(blocked ? 'block' : 'unblock', target)
      return json({ ok: true })
    }

    if (body.action === 'admin_delete_user') {
      const bad = await guardTarget(); if (bad) return json({ error: bad }, 400)
      const { data: gone } = await admin.from('profiles').select('full_name').eq('id', target).single()
      const { error } = await admin.auth.admin.deleteUser(target)
      if (error) throw error
      await audit('delete_member', target, gone?.full_name ?? '—')
      return json({ ok: true })
    }

    if (body.action === 'admin_set_password') {
      const pw = String(body.password ?? '')
      const pwBad = await passwordProblem(pw); if (pwBad) return json({ error: pwBad }, 400)
      const { error } = await admin.auth.admin.updateUserById(target, { password: pw })
      if (error) throw error
      await audit('set_password', target)
      return json({ ok: true })
    }

    return json({ error: 'unknown_action' }, 400)
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }
})
