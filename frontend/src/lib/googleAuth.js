export const CALLBACK_PATH = '/auth/callback'
const INTENT_KEY = 'agrimart_google_intent'
const FAILURE = 'Google sign-in could not be completed. Please try again.'
export const isMarketplaceRole = role => role === 'farmer' || role === 'buyer'

export function hasGoogleIdentity(user) {
  return user?.app_metadata?.provider === 'google' ||
    user?.app_metadata?.providers?.includes('google') ||
    user?.identities?.some(identity => identity.provider === 'google')
}

export async function startGoogleSignIn(auth, role, browser = window, env = {
  VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
  VITE_SUPABASE_ANON_KEY: import.meta.env.VITE_SUPABASE_ANON_KEY
}) {
  if (!['http:', 'https:'].includes(browser.location.protocol)) {
    throw new Error('Open the AgriMart web app to sign in with Google.')
  }
  // Check the public provider list before leaving AgriMart. A disabled provider
  // otherwise leaves the user on a Supabase JSON error page.
  const response = await fetch(`${env.VITE_SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/settings`, {
    headers: { apikey: env.VITE_SUPABASE_ANON_KEY },
    signal: AbortSignal.timeout(10000)
  }).catch(() => null)
  if (!response) throw new Error('Could not reach sign-in services. Please try again.')
  if (response.status === 401 || response.status === 403) {
    throw new Error('Google sign-in is not configured correctly for this site. Please try again later.')
  }
  if (!response.ok) throw new Error('Could not reach sign-in services. Please try again.')
  const settings = await response.json().catch(() => null)
  if (!settings) throw new Error('Could not reach sign-in services. Please try again.')
  if (!settings.external?.google) {
    throw new Error('Google sign-in is unavailable. Use your email or phone for now.')
  }

  const { data, error } = await auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: browser.location.origin + CALLBACK_PATH,
      skipBrowserRedirect: true
    }
  })
  if (error || !data?.url) throw new Error(FAILURE)
  browser.sessionStorage.setItem(INTENT_KEY, isMarketplaceRole(role) ? role : 'login')
  browser.location.assign(data.url)
}

export async function finishGoogleSignIn(auth, browser = window) {
  const url = new URL(browser.location.href)
  const hash = new URLSearchParams(url.hash.slice(1))
  const code = url.searchParams.get('code')
  browser.history.replaceState(browser.history.state, '', CALLBACK_PATH)
  const intent = browser.sessionStorage.getItem(INTENT_KEY)
  browser.sessionStorage.removeItem(INTENT_KEY)
  const denied = url.searchParams.get('error') || hash.get('error')
  if (denied === 'access_denied') throw new Error('Google sign-in was cancelled.')
  const failed = ['error_description', 'error_code'].some(key => url.searchParams.has(key) || hash.has(key))
  if (denied || !intent || !code || failed) {
    throw new Error(FAILURE)
  }

  const flowId = url.searchParams.get('sb_flow_id')
  const { data, error } = await auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined)
  const session = data?.session
  if (error || !session?.access_token || !session.user?.id || !hasGoogleIdentity(session.user)) {
    throw new Error(FAILURE)
  }
  return { userId: session.user.id, role: isMarketplaceRole(intent) ? intent : null }
}
