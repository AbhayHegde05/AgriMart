// Status normalization and action mapping shared by the buyer forward-booking
// page, the farmer incoming-bookings view, and the pooled-listings page.
// Pure data so node --test suites can cover every transition.

const STATUS_ALIASES = {
  pending: 'pending',
  open: 'pending',
  requested: 'pending',
  accepted: 'accepted',
  confirmed: 'accepted',
  approved: 'accepted',
  active: 'accepted',
  fulfilled: 'fulfilled',
  completed: 'fulfilled',
  delivered: 'fulfilled',
  rejected: 'rejected',
  declined: 'rejected',
  cancelled: 'cancelled',
  canceled: 'cancelled',
  closed: 'cancelled',
}

// Maps to common:status.* keys resolved by StatusBadge.
export const BOOKING_STATUS_CONFIG = {
  pending: { statusKey: 'pending', badgeStatus: 'pending', variant: 'warning' },
  accepted: { statusKey: 'accepted', badgeStatus: 'accepted', variant: 'success' },
  fulfilled: { statusKey: 'fulfilled', badgeStatus: 'fulfilled', variant: 'success' },
  rejected: { statusKey: 'rejected', badgeStatus: 'rejected', variant: 'danger' },
  cancelled: { statusKey: 'cancelled', badgeStatus: 'cancelled', variant: 'default' },
}

export function normalizeBookingStatus(status) {
  const key = String(status ?? '').trim().toLowerCase()
  return STATUS_ALIASES[key] || 'pending'
}

export function bookingStatusConfig(status) {
  return BOOKING_STATUS_CONFIG[normalizeBookingStatus(status)]
}

// Farmer-side transition actions offered per booking state.
const FARMER_ACTIONS = {
  pending: ['accept', 'reject'],
  accepted: ['fulfill', 'reject'],
  fulfilled: [],
  rejected: [],
  cancelled: [],
}

// Buyer-side actions: a buyer may cancel until the booking is fulfilled.
const BUYER_ACTIONS = {
  pending: ['cancel'],
  accepted: ['cancel'],
  fulfilled: [],
  rejected: [],
  cancelled: [],
}

export function bookingActionsFor(status, role = 'farmer') {
  const table = role === 'buyer' ? BUYER_ACTIONS : FARMER_ACTIONS
  return table[normalizeBookingStatus(status)] || []
}

export function bookingAllows(status, action, role = 'farmer') {
  return bookingActionsFor(status, role).includes(action)
}

// Normalizes one API booking row for rendering without losing fields.
export function normalizeBooking(row) {
  if (!row || typeof row !== 'object') return null
  const id = row.id ?? row.booking_id
  if (id == null) return null
  const start = row.delivery_window_start ?? row.window_start ?? null
  const end = row.delivery_window_end ?? row.window_end ?? null
  return {
    ...row,
    id,
    listing_id: row.listing_id ?? null,
    crop_type: row.crop_type ?? '',
    quantity: Number(row.quantity ?? row.qty ?? 0),
    unit: row.unit ?? 'kg',
    price_per_unit: Number(row.price_per_unit ?? row.price_per_kg ?? row.price ?? 0),
    status: normalizeBookingStatus(row.status),
    delivery_window_start: start,
    delivery_window_end: end,
    notes: row.notes ?? '',
  }
}

export function normalizeBookings(rows) {
  if (!Array.isArray(rows)) return []
  return rows.map(normalizeBooking).filter(Boolean)
}

// Normalizes one pool row from /market/pool endpoints.
export function normalizePool(row) {
  if (!row || typeof row !== 'object') return null
  const id = row.id ?? row.pool_id
  if (id == null) return null
  const members = Array.isArray(row.member_farmer_ids)
    ? row.member_farmer_ids
    : String(row.member_farmer_ids ?? '')
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
  return {
    ...row,
    id,
    crop_type: row.crop_type ?? '',
    quantity: Number(row.quantity ?? 0),
    unit: row.unit ?? 'kg',
    target_price: Number(row.target_price ?? row.price_per_unit ?? 0),
    status: normalizeBookingStatus(row.status),
    member_farmer_ids: members,
    member_count: members.length,
  }
}

export function normalizePools(rows) {
  if (!Array.isArray(rows)) return []
  return rows.map(normalizePool).filter(Boolean)
}
