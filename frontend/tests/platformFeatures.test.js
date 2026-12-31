import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  buildSubscriptionSpec,
  channelNameFor,
  isChannelFailure,
  subscribeChanges,
  subscribeToNotifications,
  subscribeToTransportJob,
} from '../src/lib/realtime.js'
import {
  buildCheckoutOptions,
  buildPayoutPayload,
  maskDestination,
  toPaise,
  validatePayoutForm,
} from '../src/lib/payments.js'
import {
  canMoveTransport,
  formatCoordinate,
  normalizeLocation,
  normalizeTransport,
  normalizeTransportJob,
  validLatLng,
} from '../src/lib/transport.js'
import { gradeBadgeVariant, isThinFile, normalizeCreditScore } from '../src/lib/credit.js'
import { urlBase64ToUint8Array, isPushSupported } from '../src/lib/pushNotifications.js'
import { isSentryEnabled, parseTracesRate } from '../src/lib/sentry.js'

test('realtime channel names are sanitized and specs default to public/*', () => {
  assert.equal(channelNameFor(['agrimart', 'orders', 'id=eq.abc 1']), 'agrimart-orders-id-eq-abc-1')
  assert.deepEqual(channelNameFor(['a', null, '', 'b']), 'a-b')
  assert.deepEqual(buildSubscriptionSpec({ table: 'orders' }), { event: '*', schema: 'public', table: 'orders' })
  assert.equal(buildSubscriptionSpec({ table: 'orders', filter: 'id=eq.1' }).filter, 'id=eq.1')
  assert.ok(isChannelFailure('CHANNEL_ERROR'))
  assert.ok(isChannelFailure('TIMED_OUT'))
  assert.ok(!isChannelFailure('SUBSCRIBED'))
})

test('subscribeChanges wires channel, specs and teardown', () => {
  const removed = []
  const seen = []
  const subscriptions = []
  const fakeChannel = {
    on(_event, spec, handler) { subscriptions.push({ spec, handler }); return this },
    subscribe(cb) { cb('SUBSCRIBED'); return this },
  }
  const fakeClient = {
    channel(name) { seen.push(name); return fakeChannel },
    removeChannel(channel) { removed.push(channel) },
  }
  const unsubscribe = subscribeChanges(fakeClient, [{ table: 'orders', filter: 'id=eq.1' }], () => {})
  assert.match(seen[0], /^agrimart-orders-/)
  assert.equal(subscriptions[0].spec.filter, 'id=eq.1')
  unsubscribe()
  assert.equal(removed.length, 1)
  assert.equal(typeof subscribeToNotifications(null, 'u1', () => {}), 'function')
  assert.equal(typeof subscribeToTransportJob(undefined, 'j1', () => {}), 'function')
})

test('payments helpers: paise, masking, payout validation and checkout options', () => {
  assert.equal(toPaise(10), 1000)
  assert.equal(toPaise('499.5'), 49950)
  assert.equal(toPaise('junk'), 0)
  assert.equal(maskDestination('bank', '123456789012'), '••••9012')
  assert.equal(maskDestination('upi', 'farmer@okaxis'), 'fa***@okaxis')
  assert.ok(validatePayoutForm({ amount: 500, mode: 'bank', accountNumber: '123456789', ifsc: 'SBIN0001234' }).valid)
  assert.ok(!validatePayoutForm({ amount: 500, mode: 'bank', accountNumber: '123', ifsc: 'BAD' }).valid)
  assert.ok(validatePayoutForm({ amount: 500, mode: 'upi', upiId: 'farmer@okaxis' }).valid)
  assert.ok(!validatePayoutForm({ amount: 0, mode: 'upi', upiId: 'x' }).valid)
  const payload = buildPayoutPayload({ amount: '750', mode: 'bank', accountHolder: ' F One ', accountNumber: '123 456 789', ifsc: 'sbin0001234', bankName: 'SBI' })
  assert.deepEqual(payload, {
    amount: 750, payout_mode: 'bank', account_holder: 'F One',
    account_number: '123456789', ifsc: 'SBIN0001234', bank_name: 'SBI',
  })
  const options = buildCheckoutOptions({ keyId: 'rzp_test', razorpayOrderId: 'order_1', amountInr: 2800, orderId: 'o1' })
  assert.equal(options.amount, 280000)
  assert.equal(options.currency, 'INR')
})

test('transport helpers mirror the backend state machine and normalize rows', () => {
  assert.ok(canMoveTransport('Picked Up', 'In Transit'))
  assert.ok(canMoveTransport('Picked Up', 'Arrived'))
  assert.ok(!canMoveTransport('Arrived', 'In Transit'))
  assert.ok(!canMoveTransport('In Transit', 'Picked Up'))
  assert.ok(validLatLng(13.33, 77.7))
  assert.ok(!validLatLng(999, 0))
  assert.ok(!validLatLng('north', 0))
  assert.equal(formatCoordinate(13.335566), '13.33557')
  assert.equal(formatCoordinate('junk'), '')

  const loc = normalizeLocation({ id: 'l1', lat: '13.33', lng: '77.7', speed_kmh: '42' })
  assert.deepEqual([loc.lat, loc.lng, loc.speed_kmh], [13.33, 77.7, 42])
  assert.equal(normalizeLocation({ lat: 999, lng: 0 }), null)

  const transport = normalizeTransport({
    id: 't1', dispatch: 'In Transit', driver: 'Sunil', plate_num: 'KA-07',
    current_lat: 13.3, current_lng: 77.7, last_location_at: '2027-01-15T10:00:00Z',
    locations: [{ lat: 13.3, lng: 77.7 }],
  })
  assert.equal(transport.latest_location.lat, 13.3)
  assert.equal(transport.locations.length, 1)

  const job = normalizeTransportJob({ id: 'j1', origin: 'Kolar', destination: 'Mysore', status: 'open', offers: [{ id: 'o1', price: '900' }] })
  assert.equal(job.offers[0].price, 900)
  assert.equal(normalizeTransportJob(null), null)
})

test('credit display helpers', () => {
  assert.equal(gradeBadgeVariant('A'), 'success')
  assert.equal(gradeBadgeVariant('THIN'), 'warning')
  assert.equal(gradeBadgeVariant('zzz'), 'default')
  const slim = normalizeCreditScore({ user_id: 'u1', score: 812.4, grade: 'a', credit_limit_inr: '50000', reason_codes: ['KYC_VERIFIED'] })
  assert.equal(slim.score, 812)
  assert.equal(slim.grade, 'A')
  assert.equal(slim.credit_limit_inr, 50000)
  assert.ok(!isThinFile(slim))
  assert.ok(isThinFile({ grade: 'THIN' }))
  assert.equal(normalizeCreditScore({ score: 'junk' }), null)
  assert.equal(normalizeCreditScore(null), null)
})

test('push helpers: base64url conversion and support detection', () => {
  const bytes = urlBase64ToUint8Array('-_8')
  assert.deepEqual([...bytes], [251, 255])
  assert.equal(isPushSupported({}), false)
  assert.equal(isPushSupported(null), false)
})

test('sentry helpers are inert without a DSN', () => {
  assert.equal(isSentryEnabled({}), false)
  assert.equal(isSentryEnabled({ VITE_SENTRY_DSN: 'https://x@o.ingest.sentry.io/1' }), true)
  assert.equal(parseTracesRate('0.25'), 0.25)
  assert.equal(parseTracesRate('banana'), 0)
  assert.equal(parseTracesRate('7'), 1)
})

test('payment status requires a captured transaction', async () => {
  const { paymentStatus } = await import('../src/lib/payments.js')
  assert.equal(paymentStatus(null), 'Pending')
  assert.equal(paymentStatus({ status: 'Locked' }), 'Pending')
  assert.equal(paymentStatus([{ status: 'Locked', paid_at: '2026-12-31', razorpay_payment_id: 'pay_test' }]), 'Locked')
  assert.equal(paymentStatus({ status: 'Refunded' }), 'Refunded')
})
