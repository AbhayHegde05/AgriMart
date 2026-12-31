// FastAPI helpers for the transport marketplace and live tracking.
// Degrades to null/[] when the API is unreachable.
import { request } from './marketApi'
import { normalizeTransport, normalizeTransportJob, normalizeTransportOffer } from './transport'

async function call(path, options, fallback) {
  try {
    return await request(path, options)
  } catch (err) {
    console.warn('transport api degraded:', path, err?.message)
    return fallback
  }
}

export function createTransportJob(payload) {
  return call('/transport/jobs', { method: 'POST', body: payload }, null)
}

export async function fetchTransportJobs(scope = 'mine') {
  const rows = await call(`/transport/jobs?scope=${encodeURIComponent(scope)}`, null, [])
  return (Array.isArray(rows) ? rows : []).map(normalizeTransportJob).filter(Boolean)
}

export async function fetchTransportJob(jobId) {
  const row = await call(`/transport/jobs/${encodeURIComponent(String(jobId))}`, null, null)
  return normalizeTransportJob(row)
}

export function createTransportOffer(jobId, payload) {
  return call(`/transport/jobs/${encodeURIComponent(String(jobId))}/offers`, { method: 'POST', body: payload }, null)
}

export async function fetchJobOffers(jobId) {
  const rows = await call(`/transport/jobs/${encodeURIComponent(String(jobId))}/offers`, null, [])
  return (Array.isArray(rows) ? rows : []).map(normalizeTransportOffer).filter(Boolean)
}

export function acceptTransportOffer(offerId) {
  return call(`/transport/offers/${encodeURIComponent(String(offerId))}/accept`, { method: 'POST' }, null)
}

export function withdrawTransportOffer(offerId) {
  return call(`/transport/offers/${encodeURIComponent(String(offerId))}/withdraw`, { method: 'POST' }, null)
}

export function recordTransportLocation(transportId, payload) {
  return call(`/transport/transports/${encodeURIComponent(String(transportId))}/location`, { method: 'POST', body: payload }, null)
}

export async function fetchJobTracking(jobId) {
  const row = await call(`/transport/jobs/${encodeURIComponent(String(jobId))}/tracking`, null, null)
  if (!row) return null
  return { job: normalizeTransportJob(row.job || row), transport: normalizeTransport(row.transport || row) }
}

// Active deliveries for the signed-in farmer/buyer (live tracker list).
export async function fetchMyDeliveries() {
  const rows = await call('/transport/my-deliveries', null, [])
  return (Array.isArray(rows) ? rows : []).map((row) => ({
    ...row,
    transport: row.transport ? normalizeTransport({
      ...row.transport,
      locations: row.transport.locations,
      latest_location: row.transport.latest_location,
    }) : null,
  }))
}

export async function fetchTransportByOrder(orderId) {
  const row = await call(`/transport/by-order/${encodeURIComponent(String(orderId))}`, null, null)
  if (!row) return null
  const transportRow = row.transport ?? row
  if (!transportRow || !transportRow.id) return null
  return normalizeTransport({
    ...transportRow,
    locations: transportRow.locations || row.locations,
    latest_location: transportRow.latest_location || row.latest_location,
  })
}

export function updateTransportStatus(transportId, status) {
  return call(`/transport/transports/${encodeURIComponent(String(transportId))}/status`, { method: 'PATCH', body: { status } }, null)
}

export function saveTransporterProfile(payload) {
  return call('/transport/transporters/profile', { method: 'POST', body: payload }, null)
}
