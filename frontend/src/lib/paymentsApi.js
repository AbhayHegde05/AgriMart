// FastAPI helpers for Razorpay orders/verify/refunds and payout scheduling.
// Every helper degrades to null/[] so demo flows keep working offline.
import { request } from './marketApi'

async function call(path, options, fallback) {
  try {
    return await request(path, options)
  } catch (err) {
    console.warn('payments api degraded:', path, err?.message)
    return fallback
  }
}

export function fetchPaymentConfig() {
  return call('/payments/config', null, null)
}

export function createPaymentOrder(orderId) {
  return call('/payments/orders', { method: 'POST', timeoutMs: 20000, body: { order_id: orderId } }, null)
}

export function verifyPayment(payload) {
  return call('/payments/verify', { method: 'POST', timeoutMs: 20000, body: payload }, null)
}

export function confirmReceipt(orderId) {
  return call(`/payments/orders/${encodeURIComponent(String(orderId))}/confirm-receipt`, { method: 'POST', timeoutMs: 10000 }, null)
}

export function requestRefund(orderId, reason) {
  return call('/payments/refunds', { method: 'POST', body: { order_id: orderId, reason } }, null)
}

export function schedulePayout(payload) {
  return call('/payments/payouts/schedule', { method: 'POST', body: payload }, null)
}

export function cancelPayout(payoutId) {
  return call(`/payments/payouts/${encodeURIComponent(String(payoutId))}/cancel`, { method: 'POST' }, null)
}

export async function fetchMyPayouts() {
  const rows = await call('/payments/payouts/mine', null, [])
  return Array.isArray(rows) ? rows : []
}

export function demoSimulate(orderId, step) {
  return call('/payments/demo/simulate', { method: 'POST', body: { order_id: orderId, step } }, null)
}
