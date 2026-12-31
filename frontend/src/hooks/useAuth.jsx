// Shared Supabase session for Google, email and phone authentication.
import { useState, useEffect, useContext, createContext } from 'react'
import { supabase } from '../lib/supabaseClient'
import { API_BASE } from '../lib/api'
import { loadProfile } from '../lib/authProfile'
import { cacheDemoAccount, demoAccount, readDemoAccount } from '../lib/demoAccount'
import { validPoint } from '../lib/farmLocation'
import { CALLBACK_PATH, startGoogleSignIn, finishGoogleSignIn, isMarketplaceRole } from '../lib/googleAuth'

const AuthContext = createContext(null)
const DEFAULT_COUNTRY = import.meta.env.VITE_DEFAULT_COUNTRY_CODE || '91'

function normalizePhone(phone) {
  if (!phone) return phone
  let cleaned = phone.replace(/[^\d+]/g, '')
  if (!cleaned.startsWith('+')) {
    cleaned = cleaned.replace(/^0+/, '')
    cleaned = `+${DEFAULT_COUNTRY}${cleaned}`
  }
  return cleaned
}

function passwordPayload(identifier, password) {
  const value = identifier.trim()
  return value.includes('@') ? { email: value, password } : { phone: normalizePhone(value), password }
}

// A code is single-use. Finish the redirect once, even under React StrictMode.
const googleReturn = typeof window !== 'undefined' && window.location.pathname === CALLBACK_PATH
  ? finishGoogleSignIn(supabase.auth).catch(error => ({ error: error.message }))
  : null

export const AuthProvider = ({ children }) => {
  const [session, setSession] = useState(undefined)
  const [demo, setDemo] = useState(null)
  const [callback, setCallback] = useState(null)
  const [account, setAccount] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    let subscription

    async function listen() {
      const result = await googleReturn
      if (!active) return
      setCallback(result)
      // Keep the listener synchronous. Profile I/O runs outside the auth lock.
      const listener = supabase.auth.onAuthStateChange((event, next) => {
        if (!active) return
        if (next || event === 'SIGNED_OUT' || googleReturn) {
          cacheDemoAccount(null)
          setDemo(null)
        } else if (event === 'INITIAL_SESSION') {
          setDemo(readDemoAccount())
        }
        setSession(prev => event !== 'USER_UPDATED' && next && prev?.access_token === next.access_token ? prev : next)
        if (!next) setAccount(null)
      })
      subscription = listener.data.subscription
    }
    listen()
    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!session) return
    let active = true
    const id = session.user.id
    const selection = callback?.userId === id ? callback.role : null
    loadProfile(supabase, session, API_BASE, selection).then(profile => {
      const point = session.user.user_metadata?.farm_location
      if (active) setAccount({ id, profile: profile?.role === 'farmer'
        ? { ...profile, farm_location: validPoint(point) ? point : null }
        : profile })
    }).catch(() => {
      if (active) setAccount({ id, error: 'Could not load your AgriMart account. Check your connection and try again.' })
    })
    return () => { active = false }
  }, [session, callback, attempt])

  const loading = session === undefined || Boolean(session && account?.id !== session.user.id)
  const user = session?.user ?? demo?.user ?? null
  const profile = loading ? null : session ? account.profile : demo?.profile ?? null
  const profileError = session && !loading ? account.error : null
  const retryProfile = () => {
    setAccount(null)
    setAttempt(prev => prev + 1)
  }

  const signUp = async (identifier, password, role) => {
    if (!isMarketplaceRole(role)) return { error: new Error('Choose Farmer or Buyer.') }
    return supabase.auth.signUp({
      ...passwordPayload(identifier, password),
      options: { data: { role } }
    })
  }

  const signIn = (identifier, password) =>
    supabase.auth.signInWithPassword(passwordPayload(identifier, password))

  const signInWithGoogle = role => startGoogleSignIn(supabase.auth, role)

  const signInDemo = role => {
    if (session || loading || role === 'admin') return
    const preview = demoAccount(role)
    cacheDemoAccount(preview)
    setDemo(preview)
  }

  const signOut = async () => {
    cacheDemoAccount(null)
    setDemo(null)
    if (session) await supabase.auth.signOut()
  }

  const updateProfile = async (updates) => {
    if (!user) return { error: new Error('Not authenticated') }
    const changingLocation = 'farm_location' in updates
    if (changingLocation && (profile?.role !== 'farmer' ||
        (updates.farm_location !== null && !validPoint(updates.farm_location)))) {
      return { error: new Error('Invalid farm location') }
    }
    let saved = updates

    try {
      const { data: sessionData } = await supabase.auth.getSession()
      if (changingLocation && (sessionData?.session?.user?.id ?? null) !== (session?.user?.id ?? null)) {
        return { error: new Error('Please sign in again to save your location.') }
      }
      if (sessionData?.session?.user) {
        const role = profile?.role
        if (role === 'farmer' && profile?.farmer_id) {
          const payload = {}
          if ('full_name' in updates) payload.full_name = updates.full_name
          if ('district' in updates) payload.district = updates.district
          if ('marketplace_phone' in updates) payload.marketplace_phone = updates.marketplace_phone
          if ('land_size' in updates) {
            payload.land_size = updates.land_size === '' || updates.land_size == null
              ? null
              : Number(updates.land_size)
          }
          if (Object.keys(payload).length > 0) {
            const { data: row, error } = await supabase
              .from('farmers')
              .update(payload)
              .eq('farmer_id', profile.farmer_id)
              .select()
              .maybeSingle()
            if (error) return { error }
            saved = { ...updates, ...(row || {}) }
          }
          if (changingLocation) {
            // Farm coordinates stay out of marketplace-visible farmer rows.
            const { error } = await supabase.auth.updateUser({ data: { farm_location: updates.farm_location } })
            if (error) return { error }
          }
        } else if (role === 'buyer' && profile?.buyer_id) {
          const payload = {}
          for (const key of ['full_name', 'buyer_type', 'biz_name', 'gstin', 'address']) {
            if (key in updates) payload[key] = updates[key]
          }
          if (Object.keys(payload).length > 0) {
            const { data: row, error } = await supabase
              .from('buyers')
              .update(payload)
              .eq('buyer_id', profile.buyer_id)
              .select()
              .maybeSingle()
            if (error) return { error }
            saved = { ...updates, ...(row || {}) }
          }
        }
      }
    } catch (err) {
      return { error: err instanceof Error ? err : new Error(String(err)) }
    }

    const merge = prev => prev && ({ ...prev, profile: { ...prev.profile, ...saved } })
    if (session) setAccount(merge)
    else setDemo(merge)
    return { data: saved, error: null }
  }

  const createProfile = async role => {
    if (!session || !isMarketplaceRole(role)) throw new Error('Choose Farmer or Buyer.')
    const saved = await loadProfile(supabase, session, API_BASE, role)
    setAccount({ id: session.user.id, profile: saved })
  }

  return (
    <AuthContext.Provider value={{
      user,
      profile,
      loading,
      // True only for localStorage demo previews (no Supabase session).
      // Admin routes reject demo users outright.
      isDemo: !session && Boolean(demo),
      profileError,
      retryProfile,
      callbackError: callback?.error,
      signUp,
      signIn,
      signInDemo,
      signInWithGoogle,
      signOut,
      updateProfile,
      createProfile
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
