import { test } from 'node:test'
import assert from 'node:assert/strict'
import { badgesForProfile } from '../src/lib/trustBadges.js'

test('verified farmer with high trust and volume earns badges', () => {
  const badges = badgesForProfile({
    role: 'farmer', is_verified: true, trust_score: 94, completed_orders: 25,
  })
  assert.deepEqual(badges, ['verified_farmer', 'top_seller', 'experienced_farmer'])
})

test('mid-trust farmer gets trusted badge only', () => {
  assert.deepEqual(
    badgesForProfile({ role: 'farmer', is_verified: false, trust_score: 80 }),
    ['trusted_farmer']
  )
})

test('buyer badges from verification, volume and credit grade', () => {
  assert.deepEqual(
    badgesForProfile({ role: 'buyer', is_verified: true, completed_orders: 12, credit_grade: 'A' }),
    ['verified_buyer', 'regular_buyer', 'quick_payer']
  )
  assert.deepEqual(badgesForProfile({ role: 'buyer', credit_score: 780 }), ['quick_payer'])
})

test('no signals yields no badges', () => {
  assert.deepEqual(badgesForProfile({ role: 'farmer' }), [])
  assert.deepEqual(badgesForProfile(), [])
})
