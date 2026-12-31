import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { startGoogleSignIn, finishGoogleSignIn } from '../src/lib/googleAuth.js'
import { dashboardFor, loadProfile } from '../src/lib/authProfile.js'
import { demoAccount } from '../src/lib/demoAccount.js'

const env = { VITE_SUPABASE_URL: 'https://project.invalid', VITE_SUPABASE_ANON_KEY: 'fixture' }
const user = {
  id: 'user-1', email: 'admin.farmer@example.invalid', app_metadata: { provider: 'google' },
  user_metadata: { role: 'admin', full_name: 'Test User' }
}
const session = { user, access_token: 'app-session', provider_token: 'unused', refresh_token: 'fixture', expires_in: 3600 }

function tab() {
  const store = new Map()
  return {
    location: {
      protocol: 'https:', origin: 'https://agrimart.invalid',
      assign(url) { this.href = url }
    },
    sessionStorage: {
      getItem: key => store.get(key), setItem: (key, value) => store.set(key, value),
      removeItem: key => store.delete(key)
    },
    history: { replaceState(state, title, path) { this.path = path } }
  }
}

test('real Supabase SDK builds a Google PKCE URL, exchanges once and restores the session', async t => {
  const browser = tab()
  const requests = []
  const fakeFetch = async (url, options) => {
    requests.push(new URL(url).pathname)
    if (url.endsWith('/settings')) return Response.json({ external: { google: true } })
    if (new URL(url).pathname.endsWith('/logout')) return new Response(null, { status: 204 })
    assert.equal(new URL(url).searchParams.get('grant_type'), 'pkce')
    const body = JSON.parse(options.body)
    assert.equal(body.auth_code, 'one-time-code')
    assert.ok(body.code_verifier)
    return Response.json(session)
  }
  t.mock.method(globalThis, 'fetch', fakeFetch)
  const client = () => createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
    auth: { flowType: 'pkce', storage: browser.sessionStorage, autoRefreshToken: false },
    global: { fetch: fakeFetch }
  })
  const { auth } = client()
  await startGoogleSignIn(auth, 'farmer', browser, env)
  const url = new URL(browser.location.href)
  assert.equal(url.pathname, '/auth/v1/authorize')
  assert.equal(url.searchParams.get('provider'), 'google')
  assert.ok(url.searchParams.get('code_challenge'))
  const target = url.searchParams.get('redirect_to')
  assert.equal(target, browser.location.origin + '/auth/callback')
  browser.location.href = target + '?code=one-time-code'
  assert.deepEqual(await finishGoogleSignIn(auth, browser), { userId: user.id, role: 'farmer' })
  assert.equal(browser.history.path, '/auth/callback')
  const restored = client().auth
  assert.equal((await restored.getSession()).data.session.user.id, user.id)
  await assert.rejects(finishGoogleSignIn(auth, browser))
  assert.equal((await restored.signOut()).error, null)
  assert.equal((await restored.getSession()).data.session, null)
  assert.deepEqual(requests, ['/auth/v1/settings', '/auth/v1/token', '/auth/v1/logout'])
})

test('disabled provider stays on the sign-in form', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ external: { google: false } }))
  const browser = tab()
  await assert.rejects(startGoogleSignIn({}, null, browser, env), /unavailable/)
  assert.equal(browser.location.href, undefined)
})

test('a rejected Supabase key is reported as a configuration problem', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ message: 'Invalid API key' }, { status: 401 }))
  const browser = tab()
  await assert.rejects(startGoogleSignIn({}, 'farmer', browser, env), /not configured correctly/)
  assert.equal(browser.location.href, undefined)
})

test('a settings outage stays on the sign-in form', async t => {
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('network down') })
  const browser = tab()
  await assert.rejects(startGoogleSignIn({}, 'farmer', browser, env), /Could not reach sign-in services/)
  assert.equal(browser.location.href, undefined)
})

test('cancellation, missing state and failed exchanges never produce a login', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({ external: { google: true } }))
  const browser = tab()
  const auth = {
    signInWithOAuth: async () => ({ data: { url: 'https://project.invalid' } }),
    exchangeCodeForSession: t.mock.fn(async () => ({ error: new Error('private info') }))
  }
  browser.location.href = 'https://agrimart.invalid/auth/callback?code=unexpected'
  await assert.rejects(finishGoogleSignIn(auth, browser), /could not be completed/)
  await startGoogleSignIn(auth, null, browser, env)
  browser.location.href = 'https://agrimart.invalid/auth/callback#error=access_denied'
  await assert.rejects(finishGoogleSignIn(auth, browser), /cancelled/)
  assert.equal(auth.exchangeCodeForSession.mock.callCount(), 0)
  await startGoogleSignIn(auth, null, browser, env)
  browser.location.href = 'https://agrimart.invalid/auth/callback?code=expired'
  await assert.rejects(finishGoogleSignIn(auth, browser), /could not be completed/)
  assert.equal(auth.exchangeCodeForSession.mock.callCount(), 1)
})

function database(t, rows = {}) {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url, '/api/auth/me')
    assert.equal(options.headers.Authorization, 'Bearer app-session')
    return Response.json({ id: user.id, role: rows.users?.role ?? null })
  })
  return {
    rows,
    from(table) {
      return {
        select() { return this },
        eq(key, id) { assert.equal(id, user.id); return this },
        maybeSingle: async () => ({ data: rows[table] }),
        async upsert(row, { onConflict, ignoreDuplicates }) {
          assert.equal(row[onConflict], user.id)
          assert.equal(ignoreDuplicates, true)
          rows[table] ??= row
          return { error: null }
        }
      }
    }
  }
}

for (const role of ['farmer', 'buyer']) {
  test(`new ${role} profile persists and overrides later registration choices`, async t => {
    const client = database(t)
    assert.equal(await loadProfile(client, session, '/api'), null)
    assert.equal(await loadProfile(client, session, '/api', 'admin'), null)
    assert.deepEqual(client.rows, {})
    const first = await loadProfile(client, session, '/api', role)
    assert.equal(first.role, role)
    assert.equal(first[role + '_id'], user.id)
    assert.equal(first.full_name, 'Test User')
    const opposite = role === 'farmer' ? 'buyer' : 'farmer'
    const returning = await loadProfile(client, session, '/api', opposite)
    assert.deepEqual(returning, first)
    assert.equal(client.rows[opposite + 's'], undefined)
    assert.equal(dashboardFor(first.role), role === 'farmer' ? '/farmer/dashboard' : '/buyer/market')
  })
}

test('linked Google identity keeps its existing profile and saved role', async t => {
  const client = database(t, {
    users: { role: 'farmer' }, farmers: { farmer_id: user.id, full_name: 'Existing Name', district: 'Kolar' }
  })
  const linked = { ...user, app_metadata: { provider: 'email', providers: ['email', 'google'] } }
  const profile = await loadProfile(client, { ...session, user: linked }, '/api', 'buyer')
  assert.equal(profile.full_name, 'Existing Name')
  assert.equal(profile.role, 'farmer')
  assert.equal(globalThis.fetch.mock.callCount(), 1)
})

test('a failed or mismatched backend identity cannot open a dashboard', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }))
  await assert.rejects(loadProfile({}, session, '/api'), /verification failed/)
  request.mock.mockImplementation(async () => Response.json({ id: 'other', role: 'admin' }))
  await assert.rejects(loadProfile({}, session, '/api'), /Invalid account/)
})

test('password sessions retain direct Supabase access and demos are separate', async t => {
  const client = database(t, { users: { role: 'buyer' } })
  const email = { ...user, app_metadata: { provider: 'email' } }
  const profile = await loadProfile(client, { ...session, user: email }, '/api')
  assert.equal(profile.role, 'buyer')
  assert.equal(profile.buyer_id, user.id)
  assert.equal(globalThis.fetch.mock.callCount(), 0)
  assert.equal(dashboardFor(null), '/role-select')
  assert.equal(dashboardFor('admin'), '/admin')
  // No demo admin: admin access requires a real Supabase admin account.
  assert.equal(demoAccount('admin'), null)
  assert.equal(demoAccount('unknown'), null)
})
