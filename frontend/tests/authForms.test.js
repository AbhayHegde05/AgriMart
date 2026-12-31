import assert from 'node:assert/strict'
import { test } from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { StaticRouter } from 'react-router-dom/server.js'
import { createServer } from 'vite'

// Vite transforms JSX in memory. No listening port, real .env or live accounts.
test('auth forms and password actions', async t => {
  const vite = await createServer({
    configFile: false,
    envFile: false,
    envPrefix: 'AGRIMART_TEST_',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    esbuild: { jsx: 'automatic' },
    define: {
      'import.meta.env.VITE_SUPABASE_URL': JSON.stringify('https://project.invalid'),
      'import.meta.env.VITE_SUPABASE_ANON_KEY': JSON.stringify('fixture')
    }
  })
  t.after(() => vite.close())
  const { AuthProvider, useAuth } = await vite.ssrLoadModule('/src/hooks/useAuth.jsx')
  await vite.ssrLoadModule('/src/i18n/index.js')
  let actions
  function Screen({ page }) {
    actions = useAuth()
    return React.createElement(page)
  }

  for (const [page, location, expected] of [
    ['Login', '/login', 'Explore a local demo'],
    ['Register', '/register?role=farmer', 'Create Farmer Account'],
    ['Register', '/register?role=buyer', 'Create Buyer Account'],
    ['Register', '/register?role=admin', 'Create Buyer Account']
  ]) {
    const component = await vite.ssrLoadModule(`/src/pages/auth/${page}.jsx`)
    const screen = React.createElement(Screen, { page: component.default })
    const html = renderToStaticMarkup(React.createElement(StaticRouter, { location },
      React.createElement(AuthProvider, null, screen)))
    assert.match(html, /Continue with Google/)
    assert.match(html, /Email or Phone Number/)
    assert.match(html, /Password/)
    assert.ok(html.includes(expected))
    assert.doesNotMatch(html, /Create Admin Account/)
  }

  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ path: new URL(url).pathname, body: JSON.parse(options.body) })
    return Response.json({ message: 'Invalid credentials' }, { status: 400 })
  })
  const login = await actions.signIn('admin@example.invalid', 'fixture')
  assert.ok(login.error)
  assert.equal(login.data.session, null)
  assert.equal(requests.length, 1)
  assert.equal(requests[0].path, '/auth/v1/token')
  assert.equal(requests[0].body.email, 'admin@example.invalid')
  const registration = await actions.signUp('09876543210', 'fixture', 'farmer')
  assert.ok(registration.error)
  assert.equal(requests[1].path, '/auth/v1/signup')
  assert.equal(requests[1].body.phone, '+919876543210')
  assert.equal(requests[1].body.data.role, 'farmer')
  assert.ok((await actions.signUp('a@example.invalid', 'fixture', 'admin')).error)
  assert.equal(requests.length, 2)
})
