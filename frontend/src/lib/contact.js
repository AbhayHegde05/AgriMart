export const validId = id => typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)

export function phoneLink(number) {
  const clean = String(number ?? '').replace(/[\s().-]/g, '')
  if (/^[6-9]\d{9}$/.test(clean)) return 'tel:+91' + clean
  if (/^91[6-9]\d{9}$/.test(clean)) return 'tel:+' + clean
  return /^\+[1-9]\d{7,14}$/.test(clean) ? 'tel:' + clean : null
}

export function messageFor(listingId, buyerId, text) {
  const body = text.trim()
  if (!validId(listingId) || !validId(buyerId) || !body || body.length > 1500) return null
  return { listing_id: listingId, buyer_id: buyerId, body }
}
