import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cropsInSeason } from '../src/lib/cropSeasons.js'

test('kharif sowing window (July)', () => {
  const { sowingNow, harvestingNow } = cropsInSeason(7)
  assert.ok(sowingNow.includes('Tomato'))
  assert.ok(sowingNow.includes('Rice'))
  assert.ok(!harvestingNow.includes('Wheat'))
})

test('wheat harvest window (April)', () => {
  const { sowingNow, harvestingNow } = cropsInSeason(4)
  assert.ok(harvestingNow.includes('Wheat'))
  assert.ok(harvestingNow.includes('Onion'))
  assert.ok(!sowingNow.includes('Wheat'))
})

test('perennial crops harvest year-round', () => {
  for (const month of [1, 6, 12]) {
    assert.ok(cropsInSeason(month).harvestingNow.includes('Banana'))
  }
})
