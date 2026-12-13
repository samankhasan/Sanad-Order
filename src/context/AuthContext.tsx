import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Profile } from '../lib/types'
import { trackVisit } from '../lib/analytics'

interface Auth {
  session: Session | null
  profile: Profile | null
  loading: boolean
  isAdmin: boolean
  /** operator: may only add members and products */
  isOperator: boolean
  /** admin or operator */
  isStaff: boolean
  /** delivery driver: sees only the delivery screen */
  isDriver: boolean
  /** the company owner (CEO) */
  isOwner: boolean
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
  /** true after opening a password-reset link: the app asks for a new password */
  recovery: boolean
  endRecovery: () => void
}

const Ctx = createContext<Auth | null>(null)
const PROFILE_KEY = 'so.profile.v1'
function readProfile(uid: string): Profile | null {
  try { const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || 'null') as Profile | null; return p?.id === uid ? p : null } catch { return null }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [recovery, setRecovery] = useState(false)

  // the profile is cached on the device, so the app opens at once with the last known profile
  // (role, name…) and refreshes it from the server in the background; one request at a time per member
  const inflight = useRef<{ uid: string; p: Promise<void> } | null>(null)
  const loadProfile = useCallback((uid: string | undefined): Promise<void> => {
    if (!uid) { setProfile(null); try { localStorage.removeItem(PROFILE_KEY) } catch { /* ignore */ } return Promise.resolve() }
    if (inflight.current?.uid === uid) return inflight.current.p
    const p = (async () => {
      const { data, error } = await supabase.from('profiles').select('*').eq('id', uid).maybeSingle()
      if (error) return // offline / slow network: keep the cached profile
      setProfile((data as Profile) ?? null)
      try { if (data) localStorage.setItem(PROFILE_KEY, JSON.stringify(data)); else localStorage.removeItem(PROFILE_KEY) } catch { /* ignore */ }
    })().finally(() => { if (inflight.current?.p === p) inflight.current = null })
    inflight.current = { uid, p }
    return p
  }, [])

  useEffect(() => {
    // Password-reset link from the e-mail: tokens arrive in the URL (hash or ?code=)
    const consumeRecoveryLink = async () => {
      const hash = new URLSearchParams(window.location.hash.replace(/^#\/?/, ''))
      const query = new URLSearchParams(window.location.search)
      const clean = () => window.history.replaceState(null, '', window.location.pathname + '#/')
      if (hash.get('access_token') && hash.get('refresh_token')) {
        await supabase.auth.setSession({ access_token: hash.get('access_token')!, refresh_token: hash.get('refresh_token')! })
        if (hash.get('type') === 'recovery') setRecovery(true)
        clean()
      } else if (query.get('code')) {
        await supabase.auth.exchangeCodeForSession(query.get('code')!) // recovery is flagged by the PASSWORD_RECOVERY event
        clean()
      } else if (hash.get('error_description') || query.get('error_description')) {
        try { sessionStorage.setItem('so.authError', (hash.get('error_description') || query.get('error_description'))!.replace(/\+/g, ' ')) } catch { /* ignore */ }
        clean()
      }
    }
    consumeRecoveryLink().catch(() => {}).finally(() => supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      trackVisit(data.session?.user.id ?? null)
      const uid = data.session?.user.id
      const cached = uid ? readProfile(uid) : null
      if (cached) { setProfile(cached); setLoading(false); loadProfile(uid) } // show the app now, refresh quietly
      else { await loadProfile(uid); setLoading(false) }
    }))
    const { data: sub } = supabase.auth.onAuthStateChange((e, s) => {
      if (e === 'PASSWORD_RECOVERY') setRecovery(true)
      setSession(s)
      setTimeout(() => trackVisit(s?.user.id ?? null), 0)
      // defer: never await supabase calls inside this callback
      setTimeout(() => loadProfile(s?.user.id), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [loadProfile])

  const value: Auth = {
    session,
    profile,
    loading,
    isAdmin: profile?.role === 'admin',
    isOperator: profile?.role === 'operator',
    isStaff: profile?.role === 'admin' || profile?.role === 'operator',
    isDriver: profile?.role === 'driver',
    isOwner: !!profile?.is_owner,
    refreshProfile: () => loadProfile(session?.user.id),
    signOut: async () => { await supabase.auth.signOut() },
    recovery,
    endRecovery: () => setRecovery(false)
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useAuth outside provider')
  return c
}
