import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  normalizeSavedSearch,
  hasActiveFilter,
  savedSearchSignature,
  savedSearchLabel,
  readSavedSearches,
  saveSearch,
  removeSavedSearch,
  applySavedSearch,
} from '../src/lib/savedSearches.js'

function memoryStorage(initial = {}) {
  const store = { ...initial }
  return {
    getItem: (key) => (key in store ? store[key] : null),
    setItem: (key, value) => { store[key] = String(value) },
    removeItem: (key) => { delete store[key] },
  }
}

function withStorage(initial, run) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const store = memoryStorage(initial)
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store })
  try {
    return run(store)
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  }
}

test('saved searches normalize trimmed fields and detect active filters', () => {
  const normalized = normalizeSavedSearch({ crop: ' Tomato ', district: ' ', minPrice: ' 20 ', maxPrice: null })
  assert.deepEqual(normalized, { crop: 'Tomato', district: '', minPrice: '20', maxPrice: '' })
  assert.ok(hasActiveFilter(normalized))
  assert.ok(!hasActiveFilter({ crop: ' ', district: '', minPrice: '', maxPrice: '' }))
  assert.equal(savedSearchSignature({ crop: 'Tomato', minPrice: '20' }),
    savedSearchSignature({ crop: 'Tomato', district: '', minPrice: ' 20 ', maxPrice: '' }))
  assert.notEqual(savedSearchSignature({ crop: 'tomato' }),
    savedSearchSignature({ crop: 'Tomato' }))
  assert.equal(savedSearchLabel({ crop: 'Tomato', district: 'Kolar', minPrice: '20', maxPrice: '40' }),
    'Tomato · Kolar · >= 20 · <= 40')
})

test('saveSearch deduplicates signatures and caps the stored list', () => {
  withStorage({}, () => {
    saveSearch(null, { crop: 'Tomato', district: 'Kolar' })
    saveSearch(null, { crop: 'Tomato', district: 'Kolar', notes: 'ignored' })
    const rows = saveSearch(null, { crop: 'Onion', district: 'Nashik' })
    assert.equal(rows.length, 2)
    assert.equal(rows[0].crop, 'Onion')
    assert.equal(rows[0].signature, savedSearchSignature({ crop: 'Onion', district: 'Nashik' }))

    for (let i = 0; i < 12; i += 1) saveSearch(null, { crop: `crop-${i}` })
    assert.equal(readSavedSearches(null).length, 8)

    const afterRemove = removeSavedSearch(null, savedSearchSignature({ crop: 'crop-11' }))
    assert.ok(!afterRemove.some((row) => row.crop === 'crop-11'))
  })
})

test('empty filter sets never persist a saved search', () => {
  withStorage({}, () => {
    saveSearch(null, {})
    assert.deepEqual(readSavedSearches(null), [])
  })
})

test('stored rows survive malformed payloads and apply as filter patches', () => {
  withStorage({ agrimart_saved_searches: JSON.stringify([
    null,
    { signature: 'no-fields' },
    { signature: savedSearchSignature({ crop: 'Rice' }), crop: ' Rice ', minPrice: ' 30 ' },
  ]) }, () => {
    const rows = readSavedSearches(null)
    assert.deepEqual(rows.map((row) => row.signature), [
      'no-fields',
      savedSearchSignature({ crop: 'Rice' }),
    ])
    const rice = rows.find((row) => row.signature === savedSearchSignature({ crop: 'Rice' }))
    assert.deepEqual(applySavedSearch(rice), { crop: 'Rice', district: '', minPrice: '30', maxPrice: '' })
  })
  withStorage({ agrimart_saved_searches: 'not JSON' }, () => {
    assert.deepEqual(readSavedSearches(null), [])
  })
})
