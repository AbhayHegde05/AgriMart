// Farmer inventory CRUD via the FastAPI market router
// (POST/GET/PATCH/DELETE /market/listings*). Unlike the old direct
// Supabase writes, these throw on failure so pages can surface errors
// instead of pretending a change succeeded.
import { request } from './marketApi'

export async function fetchMyListings() {
  const rows = await request('/market/listings/mine')
  return Array.isArray(rows) ? rows : []
}

export function createListingItem(payload) {
  return request('/market/listings', { method: 'POST', body: payload })
}

export function updateListingItem(id, payload) {
  return request(`/market/listings/${encodeURIComponent(String(id))}`, { method: 'PATCH', body: payload })
}

export function deleteListingItem(id) {
  return request(`/market/listings/${encodeURIComponent(String(id))}`, { method: 'DELETE' })
}
