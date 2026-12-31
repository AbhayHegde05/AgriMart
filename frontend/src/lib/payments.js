// Pure helpers for Razorpay checkout + payout scheduling forms.
// The browser script loader and API calls live in razorpayCheckout.js /
// paymentsApi.js; everything here is testable without a DOM or network.

export function toPaise(amountInr) {
  const amount = Number(amountInr)
  if (!Number.isFinite(amount)) return 0
  return Math.round(amount * 100)
}

export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/
export const UPI_RE = /^[\w.\-]{2,}@[a-zA-Z]{2,}$/

export function maskDestination(mode, value) {
  const text = String(value || '')
  if (mode === 'upi') {
    const [name, handle] = text.split('@')
    return handle ? `${(name || '').slice(0, 2)}***@${handle}` : '***'
  }
  const digits = text.replace(/\D/g, '')
  return digits.length >= 4 ? `••••${digits.slice(-4)}` : '••••'
}

export function validatePayoutForm({ amount, mode = 'bank', accountNumber = '', ifsc = '', upiId = '' } = {}) {
  const errors = {}
  const value = Number(amount)
  if (!Number.isFinite(value) || value <= 0) errors.amount = 'invalid_amount'
  if (mode === 'upi') {
    if (!UPI_RE.test(String(upiId).trim())) errors.upiId = 'invalid_upi'
  } else {
    const digits = String(accountNumber).replace(/\D/g, '')
    if (digits.length < 9 || digits.length > 18) errors.accountNumber = 'invalid_account'
    if (!IFSC_RE.test(String(ifsc).trim().toUpperCase())) errors.ifsc = 'invalid_ifsc'
  }
  return { valid: Object.keys(errors).length === 0, errors }
}

export function buildPayoutPayload({ amount, mode = 'bank', accountHolder = '', accountNumber = '', ifsc = '', bankName = '', upiId = '' } = {}) {
  const payload = {
    amount: Number(amount),
    payout_mode: mode,
    account_holder: String(accountHolder).trim(),
  }
  if (mode === 'upi') {
    payload.upi_id = String(upiId).trim()
  } else {
    payload.account_number = String(accountNumber).replace(/\D/g, '')
    payload.ifsc = String(ifsc).trim().toUpperCase()
    if (bankName) payload.bank_name = String(bankName).trim()
  }
  return payload
}

export function buildCheckoutOptions({ keyId, razorpayOrderId, amountInr, orderId, name = 'AgriMart', prefill } = {}) {
  return {
    key: keyId,
    order_id: razorpayOrderId,
    amount: toPaise(amountInr),
    currency: 'INR',
    name,
    description: orderId ? `Order ${orderId}` : 'AgriMart escrow payment',
    prefill: prefill || {},
    theme: { color: '#1b6542' },
  }
}

export function paymentStatus(transactions) {
  const txn = Array.isArray(transactions) ? transactions[0] : transactions
  if (txn?.status === 'Refunded') return 'Refunded'
  return txn?.paid_at && txn?.razorpay_payment_id ? txn.status : 'Pending'
}
