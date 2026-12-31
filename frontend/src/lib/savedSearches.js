// Pure localStorage-backed saved-search store for the buyer market catalog.
// Storage is injected so node --test suites can pass a plain Map shim.

const STORAGE_KEY = 'agrimart_saved_searches'
const MAX_SAVED_SEARCHES = 8

function defaultStorage() {
  try {
    if (typeof window !== 'undefined' && window.localStorage) return window.localStorage
  } catch {
    // Some browsers throw on storage access in private mode.
  }
  try {
    if (typeof globalThis.localStorage === 'object' && globalThis.localStorage) return globalThis.localStorage
  } catch {
    // Ignore restricted storage.
  }
  return null
}

// Keep only the filter fields buyers can save, as trimmed strings, so the
// same filter set always produces the same signature regardless of input
// source (typed filters, voice filters, restored chips).
export function normalizeSavedSearch(search) {
  const pick = (value) => {
    const text = String(value ?? '').trim()
    return text ? text : ''
  }
  return {
    crop: pick(search?.crop),
    district: pick(search?.district),
    minPrice: pick(search?.minPrice),
    maxPrice: pick(search?.maxPrice),
  }
}

export function hasActiveFilter(search) {
  const normalized = normalizeSavedSearch(search)
  return Boolean(normalized.crop || normalized.district || normalized.minPrice || normalized.maxPrice)
}

export function savedSearchSignature(search) {
  const normalized = normalizeSavedSearch(search)
  return ['crop', 'district', 'minPrice', 'maxPrice']
    .map((field) => `${field}=${normalized[field]}`)
    .join('|')
}

// Human-readable chip label built from raw stored values (crop and district
// names are data values the pages translate separately).
export function savedSearchLabel(search) {
  const normalized = normalizeSavedSearch(search)
  const parts = []
  if (normalized.crop) parts.push(normalized.crop)
  if (normalized.district) parts.push(normalized.district)
  if (normalized.minPrice) parts.push(`>= ${normalized.minPrice}`)
  if (normalized.maxPrice) parts.push(`<= ${normalized.maxPrice}`)
  return parts.join(' · ')
}

function validEntry(row) {
  return row && typeof row === 'object' && typeof row.signature === 'string' && row.signature
}

export function readSavedSearches(storage) {
  const store = storage || defaultStorage()
  let rows = []
  try {
    rows = JSON.parse(store?.getItem(STORAGE_KEY) || '[]')
  } catch {
    return []
  }
  if (!Array.isArray(rows)) return []
  return rows.filter(validEntry).slice(0, MAX_SAVED_SEARCHES)
}

function persist(store, rows) {
  try {
    store?.setItem(STORAGE_KEY, JSON.stringify(rows.slice(0, MAX_SAVED_SEARCHES)))
  } catch {
    // Quota or privacy errors leave the in-memory list untouched.
  }
}

export function saveSearch(storage, search) {
  const store = storage || defaultStorage()
  const normalized = normalizeSavedSearch(search)
  if (!hasActiveFilter(normalized)) return readSavedSearches(store)

  const signature = savedSearchSignature(normalized)
  const existing = readSavedSearches(store)
  const entry = {
    ...normalized,
    signature,
    created_at: new Date().toISOString(),
  }
  const next = [entry, ...existing.filter((row) => row.signature !== signature)]
  persist(store, next)
  return readSavedSearches(store)
}

export function removeSavedSearch(storage, signature) {
  const store = storage || defaultStorage()
  const existing = readSavedSearches(store)
  persist(store, existing.filter((row) => row.signature !== signature))
  return readSavedSearches(store)
}

// Returns the filter patch a buyer page merges into its filter state.
export function applySavedSearch(entry) {
  return normalizeSavedSearch(entry)
}
