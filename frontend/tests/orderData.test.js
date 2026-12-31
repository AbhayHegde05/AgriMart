import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeOrder, readOrderCache } from '../src/lib/orderData.js'

test('reference cart keeps the cart row and listing IDs separate', () => {
  const row = normalizeOrder({
    id: 'ord_123', listing_id: 'lot-5', quantity: '25', total_cost: '700',
    produce_listings: {
      price: '28', crop_type: 'Tomato', farmer_id: 'f1',
      farmers: { full_name: 'A', district: 'Kolar' }
    }
  })
  assert.equal(row.id, 'ord_123')
  assert.equal(row.listing_id, 'lot-5')
  assert.equal(row.qty * row.price, 700)
  assert.equal(row.farmer_id, 'f1')
  assert.equal(row.district, 'Kolar')
  assert.equal(row.crop_type, 'Tomato')
  assert.deepEqual(normalizeOrder(row), row)
})

test('buyer checkout supplies the values expected by farmer dispatch', () => {
  const order = normalizeOrder({ id: 'a', qty: 20, total_amt: 600, escrow_status: 'Locked' })
  assert.equal(order.quantity, 20)
  assert.equal(order.total_cost, 600)
  assert.equal(order.price, 30)
  assert.equal(order.escrow_status, 'Locked')
  assert.equal(normalizeOrder({ ...order, escrow_status: 'Released' }).escrow_status, 'Released')
})

test('mixed caches tolerate malformed entries and invalid JSON without writes', () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let raw = 'not JSON'
  try {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true, value: { getItem: () => raw }
    })
    assert.deepEqual(readOrderCache('cart'), [])
    raw = JSON.stringify([null, {}, { id: 'bad', qty: 0 },
      { id: 'new', qty: 5, price: 30 },
      { order_id: 'old', quantity: 10, total_cost: 200, escrow_locked: true }])
    const rows = readOrderCache('cart')
    assert.deepEqual(rows.map(o => [o.id, o.total_amt]), [['new', 150], ['old', 200]])
    assert.equal(rows[1].escrow_status, 'Locked')
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  }
})
