// Buyer and farmer pages share a cache written by two versions of AgriMart.
// Keep cart row IDs distinct from listing IDs and preserve order-specific fields.
export function normalizeOrder(row) {
  const listing = row.produce_listings ?? {}
  const farmer = row.farmers ?? listing.farmers ?? {}
  const qty = Number(row.qty ?? row.quantity)
  const amount = row.total_amt ?? row.total_cost
  const price = Number(row.price_per_kg ?? row.price ?? listing.price ??
    (qty > 0 && amount != null ? amount / qty : NaN))
  const total = Number(amount ?? qty * price)
  return {
    ...row,
    id: row.id ?? row.order_id,
    listing_id: row.listing_id ?? listing.id,
    farmer_id: row.farmer_id ?? listing.farmer_id ?? farmer.farmer_id,
    farmer_name: row.farmer_name ?? farmer.full_name,
    district: row.district ?? listing.district ?? farmer.district,
    crop_type: row.crop_type ?? listing.crop_type,
    qty_avail: row.qty_avail ?? listing.qty_avail,
    ai_grade: row.ai_grade ?? listing.ai_grade,
    qty, quantity: qty,
    price, price_per_kg: price,
    total_amt: total, total_cost: total,
    escrow_status: row.escrow_status ?? (row.status === 'Completed' ? 'Released' :
      row.escrow_locked ? 'Locked' : undefined)
  }
}

export function readOrderCache(key) {
  try {
    const rows = JSON.parse(localStorage.getItem(key) || '[]')
    if (!Array.isArray(rows)) return []
    return rows.filter(row => row && (row.id != null || row.order_id != null))
      .map(normalizeOrder)
      .filter(row => Number.isFinite(row.qty) && row.qty > 0 &&
        Number.isFinite(row.price) && row.price >= 0 && Number.isFinite(row.total_amt))
  } catch {
    return []
  }
}
