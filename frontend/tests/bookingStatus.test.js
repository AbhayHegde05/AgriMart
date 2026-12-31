import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  normalizeBookingStatus,
  bookingStatusConfig,
  bookingActionsFor,
  bookingAllows,
  normalizeBooking,
  normalizeBookings,
  normalizePool,
  normalizePools,
} from '../src/lib/bookingStatus.js'

test('booking status aliases collapse to canonical states', () => {
  assert.equal(normalizeBookingStatus('Requested'), 'pending')
  assert.equal(normalizeBookingStatus('CONFIRMED'), 'accepted')
  assert.equal(normalizeBookingStatus('Delivered'), 'fulfilled')
  assert.equal(normalizeBookingStatus('canceled'), 'cancelled')
  assert.equal(normalizeBookingStatus(undefined), 'pending')
  assert.equal(normalizeBookingStatus('mystery'), 'pending')
})

test('status config resolves badge-friendly keys for every state', () => {
  for (const status of ['pending', 'accepted', 'fulfilled', 'rejected', 'cancelled']) {
    const config = bookingStatusConfig(status)
    assert.equal(config.statusKey, status)
    assert.equal(config.badgeStatus, status)
  }
})

test('farmer and buyer action tables follow the booking lifecycle', () => {
  assert.deepEqual(bookingActionsFor('Pending', 'farmer'), ['accept', 'reject'])
  assert.deepEqual(bookingActionsFor('confirmed', 'farmer'), ['fulfill', 'reject'])
  assert.deepEqual(bookingActionsFor('fulfilled', 'farmer'), [])
  assert.deepEqual(bookingActionsFor('Pending', 'buyer'), ['cancel'])
  assert.deepEqual(bookingActionsFor('active', 'buyer'), ['cancel'])
  assert.deepEqual(bookingActionsFor('declined', 'buyer'), [])
  assert.ok(bookingAllows('pending', 'reject', 'farmer'))
  assert.ok(!bookingAllows('pending', 'cancel', 'farmer'))
  assert.ok(bookingAllows('accepted', 'cancel', 'buyer'))
  assert.ok(!bookingAllows('fulfilled', 'cancel', 'buyer'))
})

test('normalizeBooking keeps API fields and tolerates naming variants', () => {
  const row = normalizeBooking({
    booking_id: 'bk-9', qty: '40', price_per_kg: '26.5',
    status: 'Confirmed', window_start: '2027-02-01', window_end: '2027-02-10',
    notes: 'Grade A packing', listing_id: 'lot-2',
  })
  assert.equal(row.id, 'bk-9')
  assert.equal(row.listing_id, 'lot-2')
  assert.equal(row.quantity, 40)
  assert.equal(row.price_per_unit, 26.5)
  assert.equal(row.unit, 'kg')
  assert.equal(row.status, 'accepted')
  assert.equal(row.delivery_window_start, '2027-02-01')
  assert.equal(row.delivery_window_end, '2027-02-10')
  assert.equal(row.notes, 'Grade A packing')
})

test('normalizeBookings drops unusable rows without touching valid ones', () => {
  const rows = normalizeBookings([
    null,
    { id: 'a', status: 'Open' },
    { booking_id: 'b' },
    'nope',
  ])
  assert.deepEqual(rows.map((r) => [r.id, r.status]), [['a', 'pending'], ['b', 'pending']])
  assert.deepEqual(normalizeBookings('nope'), [])
})

test('pool rows normalize member lists from arrays or delimited strings', () => {
  const arrayRow = normalizePool({
    pool_id: 'p1', crop_type: 'Onion', quantity: '900', unit: 'kg',
    target_price: '24', status: 'Active', member_farmer_ids: ['f1', 'f2'],
  })
  assert.equal(arrayRow.id, 'p1')
  assert.equal(arrayRow.status, 'accepted')
  assert.equal(arrayRow.member_count, 2)
  assert.deepEqual(arrayRow.member_farmer_ids, ['f1', 'f2'])

  const stringRow = normalizePool({
    id: 'p2', quantity: 5, unit: 'tonne', price_per_unit: 21000,
    status: 'Closed', member_farmer_ids: ' f1 , f3 ,,',
  })
  assert.equal(stringRow.target_price, 21000)
  assert.equal(stringRow.status, 'cancelled')
  assert.deepEqual(stringRow.member_farmer_ids, ['f1', 'f3'])
  assert.equal(stringRow.member_count, 2)
  assert.equal(normalizePool(null), null)
  assert.deepEqual(normalizePools([{ pool_id: 'x' }, {}]), [normalizePool({ pool_id: 'x' })])
})
