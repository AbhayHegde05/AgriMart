// Pure helpers for the transport marketplace and live tracking. Status
// transitions mirror backend/app/services/order_state_machine.py.

export const TRANSPORT_STATUSES = ['Picked Up', 'In Transit', 'Arrived']

const NEXT_STATUSES = {
  'Picked Up': ['In Transit', 'Arrived'],
  'In Transit': ['Arrived'],
  Arrived: [],
}

export function nextTransportStatuses(current) {
  return [...(NEXT_STATUSES[String(current || '')] || [])]
}

export function canMoveTransport(current, next) {
  return !next || next === current || nextTransportStatuses(current).includes(next)
}

export function validLatLng(lat, lng) {
  const la = Number(lat)
  const ln = Number(lng)
  return Number.isFinite(la) && Number.isFinite(ln) && la >= -90 && la <= 90 && ln >= -180 && ln <= 180
}

export function formatCoordinate(value, digits = 5) {
  const num = Number(value)
  return Number.isFinite(num) ? num.toFixed(digits) : ''
}

function numOrNull(value) {
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

export function normalizeLocation(row) {
  if (!row || typeof row !== 'object') return null
  const lat = numOrNull(row.lat ?? row.current_lat)
  const lng = numOrNull(row.lng ?? row.current_lng)
  if (lat === null || lng === null || !validLatLng(lat, lng)) return null
  return {
    id: row.id || null,
    transport_id: row.transport_id || null,
    job_id: row.job_id || null,
    lat,
    lng,
    speed_kmh: numOrNull(row.speed_kmh),
    heading: numOrNull(row.heading),
    source: row.source || 'manual',
    recorded_at: row.recorded_at || row.last_location_at || null,
  }
}

export function normalizeTransportJob(row) {
  if (!row || typeof row !== 'object') return null
  return {
    id: row.id || row.job_id || null,
    order_id: row.order_id || null,
    posted_by: row.posted_by || null,
    origin: row.origin || '',
    destination: row.destination || '',
    vehicle_type: row.vehicle_type || '',
    capacity_kg: numOrNull(row.capacity_kg),
    scheduled_for: row.scheduled_for || null,
    expected_price: numOrNull(row.expected_price),
    notes: row.notes || '',
    status: row.status || 'open',
    assigned_transporter_id: row.assigned_transporter_id || null,
    transport_id: row.transport_id || null,
    offers: Array.isArray(row.offers) ? row.offers.map(normalizeTransportOffer).filter(Boolean) : [],
    created_at: row.created_at || null,
  }
}

export function normalizeTransportOffer(row) {
  if (!row || typeof row !== 'object') return null
  return {
    id: row.id || row.offer_id || null,
    job_id: row.job_id || null,
    transporter_id: row.transporter_id || null,
    price: numOrNull(row.price) ?? 0,
    vehicle_type: row.vehicle_type || '',
    plate_num: row.plate_num || '',
    driver_name: row.driver_name || '',
    driver_phone: row.driver_phone || '',
    eta_hours: numOrNull(row.eta_hours),
    message: row.message || '',
    status: row.status || 'pending',
    created_at: row.created_at || null,
  }
}

export function normalizeTransport(row) {
  if (!row || typeof row !== 'object') return null
  const locations = Array.isArray(row.locations) ? row.locations.map(normalizeLocation).filter(Boolean) : []
  const latest = normalizeLocation(row.latest_location) ||
    normalizeLocation({ lat: row.current_lat, lng: row.current_lng, recorded_at: row.last_location_at })
  return {
    id: row.id || row.transport_id || null,
    order_id: row.order_id || null,
    job_id: row.job_id || null,
    transporter_id: row.transporter_id || null,
    driver: row.driver || row.driver_name || '',
    plate_num: row.plate_num || '',
    dispatch: row.dispatch || 'Picked Up',
    origin: row.origin || '',
    destination: row.destination || '',
    latest_location: latest,
    locations,
    last_location_at: row.last_location_at || latest?.recorded_at || null,
    updated_at: row.updated_at || null,
  }
}
