// Browser Sentry bootstrap. Inert unless VITE_SENTRY_DSN is set.
// sendDefaultPii stays off: AgriMart handles farmer/buyer personal data.
import * as Sentry from '@sentry/react'

let initialized = false

function envValue(env, name) {
  const source = env || (typeof import.meta !== 'undefined' ? import.meta.env : undefined) || {}
  return source[name]
}

export function isSentryEnabled(env) {
  return Boolean(envValue(env, 'VITE_SENTRY_DSN'))
}

export function parseTracesRate(value) {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? Math.min(1, Math.max(0, parsed)) : 0
}

export function initSentry(env) {
  if (initialized || !isSentryEnabled(env)) return false
  Sentry.init({
    dsn: envValue(env, 'VITE_SENTRY_DSN'),
    environment: envValue(env, 'VITE_SENTRY_ENVIRONMENT') || 'development',
    tracesSampleRate: parseTracesRate(envValue(env, 'VITE_SENTRY_TRACES_SAMPLE_RATE')),
    sendDefaultPii: false,
    integrations: [Sentry.browserTracingIntegration()],
  })
  initialized = true
  return true
}

export function captureError(error, context) {
  if (!initialized) return
  try {
    Sentry.captureException(error, context ? { extra: context } : undefined)
  } catch {
    // Reporting must never break the page it is reporting on.
  }
}

export function setSentryUser(userId) {
  if (!initialized) return
  try {
    Sentry.setUser(userId ? { id: String(userId) } : null)
  } catch {
    // ignore
  }
}

export { Sentry }
