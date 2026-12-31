import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabaseClient'
import { subscribeTable } from '../lib/realtime'
import { validId } from '../lib/contact'

export function useListingMessages(userId, role, thread, limit = 100) {
  const [state, setState] = useState({})
  const [version, setVersion] = useState(0)
  const refresh = useCallback(() => setVersion(previous => previous + 1), [])
  const { listing_id: listing, buyer_id: buyer, farmer_id: farmer } = thread || {}
  const key = [userId, role, listing, buyer, farmer].join('/')
  const enabled = validId(userId) && (!thread || [listing, buyer, farmer].every(validId))

  useEffect(() => {
    if (!enabled) return
    let active = true
    let latest = 0
    const field = role === 'farmer' ? 'farmer_id' : 'buyer_id'
    const load = async () => {
      const request = ++latest
      try {
        let query = supabase.from(listing ? 'listing_messages' : 'listing_inbox')
          .select('*').eq(field, userId)
        if (listing) query = query.eq('listing_id', listing).eq('buyer_id', buyer).eq('farmer_id', farmer)
        const { data, error } = await query.order('created_at', { ascending: false })
          .order('id', { ascending: false }).limit(limit)
        if (error) throw error
        if (active && request === latest) setState({ key, rows: listing ? data.reverse() : data })
      } catch {
        if (active && request === latest) setState({ key, error: true })
      }
    }
    const unsubscribe = subscribeTable(supabase, {
      table: 'listing_messages', filter: field + '=eq.' + userId, event: 'INSERT',
    }, load)
    load()
    const timer = setInterval(() => { if (!document.hidden) load() }, 15000)
    return () => { active = false; clearInterval(timer); unsubscribe() }
  }, [key, enabled, userId, role, listing, buyer, farmer, limit, version])

  return { rows: state.key === key ? state.rows : undefined, error: !enabled || (state.key === key && state.error), refresh }
}
