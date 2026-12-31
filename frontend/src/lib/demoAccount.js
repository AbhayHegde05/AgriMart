// Explicit demo buttons only. A demo never signs up or sends a password.
// Admin is deliberately excluded: the admin portal requires a real
// Supabase session whose users.role is 'admin' (verified server-side).
const DEMO_KEY = 'agrimart_demo_user'

export function demoAccount(role) {
  const id = `${role}-demo-001`
  const profiles = {
    farmer: { farmer_id: id, full_name: 'Ramesh Gowda (Demo Farmer)', district: 'Bangalore Urban', trust_score: 96 },
    buyer: { buyer_id: id, full_name: 'Metro Retail Mart (Demo Buyer)', buyer_type: 'Wholesale Buyer' }
  }
  if (!Object.hasOwn(profiles, role)) return null
  return {
    user: { id, email: `${role}@demo.com`, user_metadata: { role } },
    profile: { ...profiles[role], role }
  }
}

export function readDemoAccount() {
  try {
    const cached = JSON.parse(localStorage.getItem(DEMO_KEY))
    const account = demoAccount(cached?.profile?.role)
    return account && account.user.id === cached?.user?.id ? account : null
  } catch {
    return null
  }
}

export function cacheDemoAccount(account) {
  try {
    if (account) localStorage.setItem(DEMO_KEY, JSON.stringify(account))
    else localStorage.removeItem(DEMO_KEY)
  } catch {
    // Restricted browser storage should never block a real auth event.
  }
}
