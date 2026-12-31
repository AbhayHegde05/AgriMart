// Shared Supabase Realtime subscriptions.
// One place owns channel naming, postgres_changes specs and teardown so pages
// stop hand-rolling channels. Every helper degrades to a no-op unsubscribe
// when the client or channel API is unavailable (demo/offline mode), and
// CHANNEL_ERROR/TIMED_OUT removes the channel instead of leaking it.

export function channelNameFor(parts) {
  return (Array.isArray(parts) ? parts : [parts])
    .filter((part) => part !== undefined && part !== null && String(part) !== '')
    .map((part) => String(part).replace(/[^A-Za-z0-9_-]+/g, '-'))
    .join('-')
}

export function buildSubscriptionSpec({ table, filter, event = '*', schema = 'public' } = {}) {
  const spec = { event, schema, table }
  if (filter) spec.filter = filter
  return spec
}

export function isChannelFailure(status) {
  return status === 'CHANNEL_ERROR' || status === 'TIMED_OUT'
}

function removeChannel(client, channel) {
  try {
    if (channel && client && typeof client.removeChannel === 'function') client.removeChannel(channel)
  } catch {
    // Teardown must never throw into page cleanup.
  }
}

let subscriptionSeq = 0

export function subscribeChanges(client, specs, handler) {
  if (!client || typeof client.channel !== 'function' || !Array.isArray(specs) || specs.length === 0) {
    return () => {}
  }
  let channel = null
  try {
    const first = specs[0]
    subscriptionSeq += 1
    channel = client.channel(channelNameFor(['agrimart', first.table, first.filter || 'all', subscriptionSeq]))
    for (const spec of specs) {
      channel = channel.on('postgres_changes', buildSubscriptionSpec(spec), (payload) => {
        if (typeof handler === 'function') handler(payload, spec)
      })
    }
    channel = channel.subscribe((status) => {
      if (isChannelFailure(status)) removeChannel(client, channel)
    })
  } catch {
    removeChannel(client, channel)
    return () => {}
  }
  return () => removeChannel(client, channel)
}

export function subscribeTable(client, spec, handler) {
  return subscribeChanges(client, [spec], handler)
}

export function subscribeToOrder(client, orderId, handler) {
  if (!orderId) return () => {}
  return subscribeChanges(client, [
    { table: 'orders', filter: `id=eq.${orderId}` },
    { table: 'transports', filter: `order_id=eq.${orderId}` },
  ], handler)
}

export function subscribeToNotifications(client, userId, handler) {
  if (!userId) return () => {}
  return subscribeTable(client, { table: 'notifications', filter: `recipient=eq.${userId}` }, handler)
}

export function subscribeToForwardBookings(client, handler) {
  return subscribeTable(client, { table: 'forward_bookings' }, handler)
}

export function subscribeToPayouts(client, farmerId, handler) {
  const spec = farmerId
    ? { table: 'payout_requests', filter: `farmer_id=eq.${farmerId}` }
    : { table: 'payout_requests' }
  return subscribeTable(client, spec, handler)
}

export function subscribeToTransportJob(client, jobId, handler) {
  if (!jobId) return () => {}
  return subscribeChanges(client, [
    { table: 'transport_jobs', filter: `id=eq.${jobId}` },
    { table: 'transport_offers', filter: `job_id=eq.${jobId}` },
    { table: 'transport_locations', filter: `job_id=eq.${jobId}` },
    { table: 'transports', filter: `job_id=eq.${jobId}` },
  ], handler)
}
