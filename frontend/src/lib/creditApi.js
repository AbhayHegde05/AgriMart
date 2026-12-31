// FastAPI helpers for the internal credit score. Degrades to null offline.
import { request } from './marketApi'
import { normalizeCreditScore } from './credit'

async function call(path, options, fallback) {
  try {
    return await request(path, options)
  } catch (err) {
    console.warn('credit api degraded:', path, err?.message)
    return fallback
  }
}

export async function fetchMyCreditScore() {
  return normalizeCreditScore(await call('/credit/me', null, null))
}

export async function recomputeMyCreditScore() {
  return normalizeCreditScore(await call('/credit/me/recompute', { method: 'POST' }, null))
}

export async function fetchCreditHistory() {
  const rows = await call('/credit/me/history', null, [])
  return (Array.isArray(rows) ? rows : []).map(normalizeCreditScore).filter(Boolean)
}
