import { hasGoogleIdentity, isMarketplaceRole } from './googleAuth.js'

export const dashboardFor = role => ({
  farmer: '/farmer/dashboard',
  buyer: '/buyer/market',
  admin: '/admin/metrics'
})[role] || '/role-select'

async function storedRole(client, id) {
  const { data, error } = await client.from('users').select('role').eq('id', id).maybeSingle()
  if (error) throw error
  return data?.role ?? null
}

async function verifiedRole(session, apiBase) {
  const response = await fetch(`${apiBase}/auth/me`, {
    headers: { Authorization: `Bearer ${session.access_token}` },
    cache: 'no-store',
    signal: AbortSignal.timeout(15000)
  })
  if (!response.ok) throw new Error('Session verification failed')
  const account = await response.json()
  if (account.id !== session.user.id || account.role === undefined) throw new Error('Invalid account')
  return account.role
}

// Keep profile reads and writes on the existing RLS-protected Supabase client.
// Never overwrite a returning user's profile, even after concurrent sign-ins.
async function insertMissing(client, table, row, key) {
  const { error } = await client.from(table).upsert(row, { onConflict: key, ignoreDuplicates: true })
  if (error) throw error
}

export async function loadProfile(client, session, apiBase, selection = null) {
  const { user } = session
  const google = hasGoogleIdentity(user)
  let role = google ? await verifiedRole(session, apiBase) : await storedRole(client, user.id)

  if (role === null) {
    // Email/phone registration supplies its own non-privileged role. Google
    // registration carries a selection across the redirect in this tab only.
    const choice = selection ?? (google ? null : user.user_metadata?.role)
    if (!isMarketplaceRole(choice)) return null
    await insertMissing(client, 'users', {
      id: user.id, email: user.email || null, phone: user.phone || null, role: choice
    }, 'id')
    role = await storedRole(client, user.id)
  }

  if (role === 'admin') return { user_id: user.id, full_name: 'AgriMart Admin', role }
  if (!isMarketplaceRole(role)) throw new Error('Unknown account role')

  const farmer = role === 'farmer'
  const table = farmer ? 'farmers' : 'buyers'
  const key = farmer ? 'farmer_id' : 'buyer_id'
  const read = () => client.from(table).select('*').eq(key, user.id).maybeSingle()
  let result = await read()
  if (result.error) throw result.error
  if (!result.data) {
    // A previous attempt may have saved the users row before the profile.
    const name = user.user_metadata?.full_name || user.user_metadata?.name
    await insertMissing(client, table, {
      [key]: user.id,
      full_name: name || (farmer ? 'Farmer Partner' : 'Wholesale Buyer'),
      ...(farmer ? { district: 'Bangalore Urban' } : { buyer_type: 'Wholesaler', address: 'Karnataka' })
    }, key)
    result = await read()
    if (result.error || !result.data) throw new Error('Could not load the saved profile')
  }
  return { ...result.data, role }
}
