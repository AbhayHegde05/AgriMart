// Admin portal API client. Every call goes to the FastAPI admin router
// (backend/app/routers/admin.py) with the signed-in admin's Supabase
// session token; the backend re-verifies the admin role server-side.
// Unlike marketApi's degrading helpers, these throw on failure so admin
// pages can surface a proper error state instead of demo placeholders.
// Admin aggregation endpoints fan out to several tables, so they get a
// longer timeout than the default marketplace helpers.
import { request } from './marketApi'

const ADMIN_TIMEOUT_MS = 20000

export function fetchAdminOverview() {
  return request('/admin/overview', { timeoutMs: ADMIN_TIMEOUT_MS })
}

export function fetchAdminActivity(limit = 8) {
  return request(`/admin/activity?limit=${limit}`, { timeoutMs: ADMIN_TIMEOUT_MS })
}

export function fetchAdminUsers() {
  return request('/admin/users', { timeoutMs: ADMIN_TIMEOUT_MS })
}

export function setUserVerified(userId, verified) {
  return request(`/admin/users/${encodeURIComponent(String(userId))}/verify`, {
    method: 'PATCH',
    body: { verified },
    timeoutMs: ADMIN_TIMEOUT_MS,
  })
}

export function fetchAdminEscrow() {
  return request('/admin/escrow', { timeoutMs: ADMIN_TIMEOUT_MS })
}

export function releaseEscrow(txnId) {
  return request(`/admin/escrow/${encodeURIComponent(String(txnId))}/release`, { method: 'POST', timeoutMs: ADMIN_TIMEOUT_MS })
}

export function refundEscrow(txnId) {
  return request(`/admin/escrow/${encodeURIComponent(String(txnId))}/refund`, { method: 'POST', timeoutMs: ADMIN_TIMEOUT_MS })
}

export function fetchAdminDisputes() {
  return request('/admin/disputes', { timeoutMs: ADMIN_TIMEOUT_MS })
}

export function resolveDispute(disputeId, decision) {
  return request(`/admin/disputes/${encodeURIComponent(String(disputeId))}/resolve`, {
    method: 'POST',
    body: { decision },
    timeoutMs: ADMIN_TIMEOUT_MS,
  })
}

export function fetchFraudQueue() {
  return request('/admin/fraud-queue', { timeoutMs: ADMIN_TIMEOUT_MS })
}

// Fraud engine (backend/app/routers/fraud.py): risk-level definitions and
// per-account scoring. Scoring is admin-only server-side.
export function fetchRiskLevels() {
  return request('/fraud/risk-levels', { timeoutMs: ADMIN_TIMEOUT_MS })
}

export function scoreFraudAccount(payload) {
  return request('/fraud/score-account', { method: 'POST', body: payload, timeoutMs: ADMIN_TIMEOUT_MS })
}

// Kiosks: resolves to { kiosks, source } where source is 'database' once
// the kiosks migration is applied, or 'memory' (process-local seed store).
export function fetchKiosks() {
  return request('/admin/kiosks', { timeoutMs: ADMIN_TIMEOUT_MS })
}

export function createKiosk(payload) {
  return request('/admin/kiosks', { method: 'POST', body: payload, timeoutMs: ADMIN_TIMEOUT_MS })
}

export function updateKiosk(id, payload) {
  return request(`/admin/kiosks/${encodeURIComponent(String(id))}`, { method: 'PATCH', body: payload, timeoutMs: ADMIN_TIMEOUT_MS })
}
