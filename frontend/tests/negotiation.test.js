import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  parseNegotiation,
  hasSuggestion,
  classifyCounter,
  formatCounterPrice,
  negotiationDisplay,
} from '../src/lib/negotiation.js'

test('suggestions parse snake_case and camelCase payloads', () => {
  assert.deepEqual(parseNegotiation({ suggested_counter: 26, market_median: 28, rationale: 'below median' }), {
    suggested_counter: 26, rationale: 'below median', market_median: 28,
  })
  assert.deepEqual(parseNegotiation({ suggestedCounter: '30', marketMedian: 'n/a' }), {
    suggested_counter: 30, rationale: '', market_median: null,
  })
  assert.deepEqual(parseNegotiation(null), {
    suggested_counter: null, rationale: '', market_median: null,
  })
})

test('hasSuggestion requires a finite counter price', () => {
  assert.ok(hasSuggestion({ suggested_counter: 24 }))
  assert.ok(!hasSuggestion({ suggested_counter: null }))
  assert.ok(!hasSuggestion({ suggested_counter: 'oops' }))
  assert.ok(!hasSuggestion(null))
})

test('counter classification reports where the number lands', () => {
  assert.equal(classifyCounter(28, 30, 24), 'closer_to_asking')
  assert.equal(classifyCounter(25, 30, 24), 'closer_to_offer')
  assert.equal(classifyCounter(27, 30, 24), 'balanced')
  assert.equal(classifyCounter(32, 30, null), 'at_or_above_asking')
  assert.equal(classifyCounter(20, null, 24), 'at_or_below_offer')
  assert.equal(classifyCounter(27, 30, null), 'balanced')
  assert.equal(classifyCounter(null, 30, 24), 'unknown')
})

test('counter prices format with rupee symbols only when numeric', () => {
  assert.equal(formatCounterPrice(26), '₹26')
  assert.equal(formatCounterPrice(26.5), '₹26.50')
  assert.equal(formatCounterPrice('x'), '')
})

test('negotiationDisplay builds the inline render record or degrades to null', () => {
  const display = negotiationDisplay(
    { suggested_counter: 27, market_median: 29, rationale: 'APMC median gap' },
    32, 24
  )
  assert.equal(display.counter_label, '₹27')
  assert.equal(display.median_label, '₹29')
  assert.equal(display.position, 'closer_to_offer')
  assert.equal(display.rationale, 'APMC median gap')

  const bare = negotiationDisplay({ suggestedCounter: 28 }, 30, 25)
  assert.equal(bare.median_label, '')
  assert.equal(negotiationDisplay({ market_median: 30 }, 30, 25), null)
  assert.equal(negotiationDisplay(null, 30, 25), null)
})
