// Typed fetch helpers for the FastAPI marketplace endpoints shared with the
// backend (price insights, forward bookings, pools, yield forecast, invoices,
// notifications, KYC and analytics). Every helper degrades to null so pages can
// hide panels instead of crashing when the API is unreachable.
import { API_BASE } from './api'
import { supabase } from './supabaseClient'

async function authHeaders() {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data?.session?.access_token
    return token ? { Authorization: `Bearer ${token}` } : {}
  } catch {
    return {}
  }
}

export async function request(path, options = {}) {
  const { method = 'GET', body, timeoutMs = 6000 } = options || {}
  const headers = { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(await authHeaders()) }
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      cache: 'no-store',
    })
    if (!response.ok) throw new Error(`market api ${method} ${path} failed (${response.status})`)
    return await response.json()
  } finally {
    clearTimeout(timer)
  }
}

async function fetchOr(path, options, fallback) {
  try {
    return await request(path, options)
  } catch (err) {
    console.warn('market api degraded:', path, err?.message)
    return fallback
  }
}

function queryString(params) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      search.set(key, String(value))
    }
  }
  const query = search.toString()
  return query ? `?${query}` : ''
}

// Price discovery
export function fetchPriceInsights(cropType, district) {
  return fetchOr(`/market/price-insights${queryString({ crop_type: cropType, district })}`, null, null)
}
export function fetchPriceTrends(cropType, district, weeks = 12) {
  return fetchOr(`/market/price-trends${queryString({ crop_type: cropType, district, weeks })}`, null, null)
}

// Price alerts (buyer/farmer saved target prices with notify-on-crossing)
export function createPriceAlert(payload) {
  return fetchOr('/market/price-alerts', { method: 'POST', body: payload }, null)
}
export async function fetchMyPriceAlerts() {
  const result = await fetchOr('/market/price-alerts/mine', null, null)
  return Array.isArray(result?.alerts) ? result.alerts : []
}
export function deletePriceAlert(id) {
  return fetchOr(`/market/price-alerts/${encodeURIComponent(String(id))}`, { method: 'DELETE' }, null)
}
export function checkPriceAlerts() {
  return fetchOr('/market/price-alerts/check', { method: 'POST' }, null)
}

// Farmer supply pools
export function fetchPoolDetail(poolId) {
  return fetchOr(`/market/pool/${encodeURIComponent(String(poolId))}`, null, null)
}
export async function fetchOpenPools() {
  const rows = await fetchOr('/market/pool/open', null, [])
  return Array.isArray(rows) ? rows : []
}

// Forward bookings
export function createForwardBooking(payload) {
  return fetchOr('/market/forward-bookings', { method: 'POST', body: payload }, null)
}
export async function fetchMyBookings() {
  const rows = await fetchOr('/market/forward-bookings/mine', null, [])
  return Array.isArray(rows) ? rows : []
}
export function updateForwardBooking(id, action) {
  return fetchOr(`/market/forward-bookings/${encodeURIComponent(String(id))}`, { method: 'PATCH', body: { action } }, null)
}

// Group pooling
export function createPool(payload) {
  return fetchOr('/market/pool', { method: 'POST', body: payload }, null)
}
export async function fetchMyPools() {
  const rows = await fetchOr('/market/pool/mine', null, [])
  return Array.isArray(rows) ? rows : []
}

// Yield forecast
export function fetchYieldForecast(farmId, cropType) {
  return fetchOr(`/market/yield-forecast${queryString({ farm_id: farmId, crop_type: cropType })}`, null, null)
}

// Negotiation assistant
export function fetchNegotiationSuggestion(payload) {
  return fetchOr('/chatbot/negotiation-suggest', { method: 'POST', body: payload }, null)
}

// Invoices
export function fetchInvoice(orderId) {
  return fetchOr(`/market/invoices/${encodeURIComponent(String(orderId))}`, null, null)
}

// Notifications
export async function fetchNotifications() {
  const rows = await fetchOr('/notifications', null, [])
  return Array.isArray(rows) ? rows : []
}
export function markNotificationRead(id) {
  return fetchOr(`/notifications/${encodeURIComponent(String(id))}`, { method: 'PATCH', body: { read: true } }, null)
}

// KYC
export function submitKycDocument(payload) {
  return fetchOr('/kyc/documents', { method: 'POST', body: payload }, null)
}
export function submitFarmerCredentials(payload) {
  return fetchOr('/kyc/farmer-credentials', { method: 'POST', body: payload }, null)
}
export function fetchKycStatus() {
  return fetchOr('/kyc/status', null, null)
}
export async function fetchPendingKycDocuments() {
  const rows = await fetchOr('/kyc/admin/pending', null, [])
  return Array.isArray(rows) ? rows : []
}
export function decideKycDocument(documentId, decision, reason) {
  return fetchOr(`/kyc/admin/${encodeURIComponent(String(documentId))}`, {
    method: 'PATCH',
    body: reason ? { decision, reason } : { decision },
  }, null)
}

// Price insights refresh (service-role RPC via the backend; call after
// listing changes, best-effort)
export function refreshPriceInsights(cropType, district) {
  return fetchOr('/market/price-insights/refresh', { method: 'POST', body: { crop_type: cropType, district } }, null)
}

// Notification preferences, push subscriptions and admin dispatch
export function fetchNotificationPreferences() {
  return fetchOr('/notifications/preferences', null, null)
}
export function saveNotificationPreferences(payload) {
  return fetchOr('/notifications/preferences', { method: 'PUT', body: payload }, null)
}
export function savePushSubscription(payload) {
  return fetchOr('/notifications/push-subscriptions', { method: 'POST', body: payload }, null)
}
export function removePushSubscription(endpoint) {
  return fetchOr(`/notifications/push-subscriptions${queryString({ endpoint })}`, { method: 'DELETE' }, null)
}
export function dispatchNotification(payload) {
  return fetchOr('/notifications/dispatch', { method: 'POST', body: payload }, null)
}

// Analytics
export function fetchFarmerAnalytics() {
  return fetchOr('/analytics/farmer/summary', null, null)
}
export function fetchBuyerAnalytics() {
  return fetchOr('/analytics/buyer/summary', null, null)
}
export function fetchAdminAnalytics() {
  return fetchOr('/analytics/admin/overview', null, null)
}

