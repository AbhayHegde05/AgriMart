// Trust badge derivation from profile/credit signals (pure, unit-tested).
// Keys map to common:badges.<key> i18n strings.

export function badgesForProfile({
  role,
  is_verified,
  trust_score,
  completed_orders,
  credit_grade,
  credit_score,
} = {}) {
  const badges = []
  const trust = Number(trust_score) || 0
  const completed = Number(completed_orders) || 0
  const score = Number(credit_score) || 0

  if (is_verified) badges.push(role === 'buyer' ? 'verified_buyer' : 'verified_farmer')
  if (role === 'farmer') {
    if (trust >= 90) badges.push('top_seller')
    if (trust >= 75 && trust < 90) badges.push('trusted_farmer')
    if (completed >= 10) badges.push('experienced_farmer')
  }
  if (role === 'buyer') {
    if (completed >= 10) badges.push('regular_buyer')
    if (credit_grade === 'A' || score >= 750) badges.push('quick_payer')
  }
  return badges
}
