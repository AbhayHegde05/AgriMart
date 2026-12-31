// Razorpay Checkout.js loader + one-call "pay for this order" flow.
// Loads https://checkout.razorpay.com/v1/checkout.js lazily (only when the
// backend reports payments enabled), creates the gateway order, opens the
// modal and verifies the signature through the backend. Resolves null when
// payments are disabled/unavailable so demo checkout stays untouched.
import { buildCheckoutOptions } from './payments'
import { createPaymentOrder, fetchPaymentConfig, verifyPayment } from './paymentsApi'

const CHECKOUT_URL = 'https://checkout.razorpay.com/v1/checkout.js'
let scriptPromise = null

export function loadRazorpayScript(doc) {
  const ownerDocument = doc || (typeof document !== 'undefined' ? document : null)
  if (!ownerDocument) return Promise.resolve(false)
  const win = ownerDocument.defaultView || (typeof window !== 'undefined' ? window : null)
  if (win && win.Razorpay) return Promise.resolve(true)
  if (scriptPromise) return scriptPromise
  scriptPromise = new Promise((resolve) => {
    try {
      const script = ownerDocument.createElement('script')
      script.src = CHECKOUT_URL
      script.async = true
      script.onload = () => resolve(true)
      script.onerror = () => { scriptPromise = null; resolve(false) }
      ownerDocument.head.appendChild(script)
    } catch {
      resolve(false)
    }
  })
  return scriptPromise
}

export async function payOrderWithRazorpay(order, { prefill } = {}) {
  const config = await fetchPaymentConfig()
  if (!config?.enabled || !config.key_id || !order?.id) return null
  const loaded = await loadRazorpayScript()
  if (!loaded || typeof window === 'undefined' || !window.Razorpay) return null
  const created = await createPaymentOrder(order.id)
  if (!created?.razorpay_order_id || created.currency !== 'INR' ||
      created.amount !== Math.round(Number(order.total_amt ?? order.total_cost) * 100)) return null

  return new Promise((resolve) => {
    let settled = false
    const done = (value) => { if (!settled) { settled = true; resolve(value) } }
    const options = buildCheckoutOptions({
      keyId: config.key_id,
      razorpayOrderId: created.razorpay_order_id,
      amountInr: created.amount / 100,
      orderId: order.id,
      prefill,
    })
    options.handler = async (response) => {
      if (response.razorpay_order_id !== created.razorpay_order_id) return done(null)
      const verified = await verifyPayment({
        razorpay_order_id: response.razorpay_order_id,
        razorpay_payment_id: response.razorpay_payment_id,
        razorpay_signature: response.razorpay_signature,
      })
      done(verified?.paid_at && verified.razorpay_payment_id === response.razorpay_payment_id ? { status: 'paid', transaction: verified, paymentId: response.razorpay_payment_id } : null)
    }
    options.modal = { ondismiss: () => done({ status: 'dismissed' }) }
    try {
      new window.Razorpay(options).open()
    } catch {
      done(null)
    }
  })
}
