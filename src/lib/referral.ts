import { supabase } from './supabase'

const KEY = 'so.ref'
export const INVITE_BASE = 'https://app.sanadcompany.com/'
export const inviteLink = (code: string) => `${INVITE_BASE}?ref=${encodeURIComponent(code)}`

/** Keep an invite code from the opening link (?ref=CODE, before or inside the #/ route) until the member is signed in. */
export function captureReferral() {
  try {
    const fromSearch = new URLSearchParams(location.search).get('ref')
    const hashQuery = location.hash.includes('?') ? location.hash.slice(location.hash.indexOf('?')) : ''
    const code = fromSearch || new URLSearchParams(hashQuery).get('ref')
    if (code && /^[A-Za-z0-9]{4,12}$/.test(code)) localStorage.setItem(KEY, code.toUpperCase())
  } catch { /* storage off */ }
}

/** Once signed in: link the member to the inviter (the server checks it is a new member), then forget the code. */
export async function claimStoredReferral() {
  let code: string | null = null
  try { code = localStorage.getItem(KEY) } catch { return }
  if (!code) return
  const { data, error } = await supabase.rpc('claim_referral', { p_code: code })
  if (!error && data !== 'not_signed_in') { try { localStorage.removeItem(KEY) } catch { /* ignore */ } }
}
