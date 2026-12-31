// Pure helpers for the internal credit score card (backend computes the
// score in app.services.credit_scoring; this only shapes display data).

export const CREDIT_GRADES = ['A', 'B', 'C', 'D', 'E', 'THIN']

const GRADE_BADGE = { A: 'success', B: 'primary', C: 'warning', D: 'danger', E: 'danger', THIN: 'warning' }

export function gradeBadgeVariant(grade) {
  return GRADE_BADGE[String(grade || '').toUpperCase()] || 'default'
}

export function isThinFile(score) {
  return String(score?.grade || '').toUpperCase() === 'THIN' ||
    (Array.isArray(score?.reason_codes) && score.reason_codes.includes('THIN_FILE'))
}

export function normalizeCreditScore(row) {
  if (!row || typeof row !== 'object') return null
  const score = Number(row.score)
  if (!Number.isFinite(score)) return null
  const grade = String(row.grade || '').toUpperCase()
  return {
    user_id: row.user_id || null,
    role: row.role || null,
    score: Math.round(score),
    grade: CREDIT_GRADES.includes(grade) ? grade : 'E',
    credit_limit_inr: Number(row.credit_limit_inr) || 0,
    reason_codes: Array.isArray(row.reason_codes) ? row.reason_codes.map(String) : [],
    factors: row.factors && typeof row.factors === 'object' ? row.factors : {},
    computed_at: row.computed_at || null,
    expires_at: row.expires_at || null,
  }
}
