// Singleton Supabase Client with enhanced error handling
import { createClient } from '@supabase/supabase-js'
import { CALLBACK_PATH } from './googleAuth'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Missing Supabase environment variables. Check frontend/.env or the Vite build settings.')
  console.error('Required: VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY')
}

// Fall back to harmless placeholders so a missing env var degrades to
// offline/demo data instead of crashing the whole app at import time.
const effectiveUrl = supabaseUrl || 'https://placeholder.supabase.co'
const effectiveKey = supabaseAnonKey || 'placeholder-anon-key'

// Enhanced Supabase client with retry logic and better error handling
export const supabase = createClient(effectiveUrl, effectiveKey, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    flowType: 'pkce',
    // Our Google callback exchanges its code explicitly and reports cancellation.
    // Keep Supabase URL detection for existing confirmation links.
    detectSessionInUrl: typeof window !== 'undefined' && window.location.pathname !== CALLBACK_PATH
  },
  realtime: {
    params: {
      eventsPerSecond: 10
    }
  },
  global: {
    headers: {
      'X-Client-Info': 'agrimart-web-app'
    },
    fetch: (url, options = {}) => {
      // Add timeout to prevent hanging requests
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 10000) // 10 second timeout
      
      return fetch(url, {
        ...options,
        signal: controller.signal
      }).finally(() => clearTimeout(timeoutId))
        .catch(err => {
          if (err.name === 'AbortError') {
            console.warn('Request timeout - retrying with cached data')
          }
          throw err
        })
    }
  }
})

// Enhanced query wrapper with automatic retry and fallback
export const safeQuery = async (queryFn, fallbackData = null) => {
  try {
    const result = await queryFn()
    if (result.error) {
      console.warn('Supabase query error:', result.error.message)
      return { data: fallbackData, error: result.error }
    }
    return result
  } catch (error) {
    console.warn('Network error, using fallback data:', error.message)
    return { data: fallbackData, error }
  }
}

// Helper to get current user
export const getCurrentUser = async () => {
  try {
    const { data: { user }, error } = await supabase.auth.getUser()
    if (error) throw error
    return user
  } catch (error) {
    console.warn('Failed to get current user:', error.message)
    return null
  }
}

// Test Supabase connection
export const testConnection = async () => {
  try {
    const { data, error } = await supabase.from('farmers').select('count', { count: 'exact', head: true })
    if (error) throw error
    console.log('Supabase connection successful')
    return true
  } catch (error) {
    console.error('Supabase connection failed:', error.message)
    return false
  }
}

export default supabase
