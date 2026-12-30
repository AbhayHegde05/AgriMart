#!/usr/bin/env node

// Local diagnostics only. This checks configuration and contacts the configured
// services. It never prints key values or sends credentials to either endpoint.
const { lookup } = require('node:dns/promises');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const publicRequired = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'];
const publicNames = [...publicRequired, 'VITE_API_URL', 'VITE_DEFAULT_COUNTRY_CODE'];
const serverRequired = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_KEY', 'JWT_SECRET'];
let issues = 0;
let warnings = 0;

function error(message) {
  issues++;
  console.error('[ERROR]', message);
}

function warn(message) {
  warnings++;
  console.warn('[WARN]', message);
}

function readEnv(folder, report) {
  const file = path.join(root, folder, '.env');
  if (!fs.existsSync(file)) {
    report(folder + '/.env missing. Start with ' + folder + '/.env.example');
    return {};
  }
  const values = {};
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?(\w+)\s*=\s*(.*)$/);
    if (match) values[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return values;
}

function isConfigured(value) {
  return value && !value.startsWith('your-') && !value.startsWith('https://your-project.');
}

function checkSettings(env, names, report) {
  for (const name of names) {
    if (isConfigured(env[name])) console.log('[OK]', name, 'is set');
    else report(name + ' is missing or still uses an example value');
  }
}

async function checkSupabase(value) {
  if (!isConfigured(value)) return;
  let url;
  try {
    url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error();
  } catch {
    error('VITE_SUPABASE_URL must be an HTTP or HTTPS project URL');
    return;
  }
  try {
    await lookup(url.hostname);
    console.log('[OK] Supabase hostname resolves');
  } catch {
    error('Cannot resolve the Supabase hostname. Check the project URL and DNS.');
    return;
  }
  try {
    // Even an HTTP error confirms reachability. This does not test authentication.
    const response = await fetch(url.origin, { signal: AbortSignal.timeout(5000) });
    await response.body?.cancel();
    console.log('[OK] Supabase responded with HTTP', response.status);
  } catch {
    error('Cannot reach Supabase. Check project status and connectivity.');
  }
}

async function checkBackend(apiBase) {
  try {
    const base = new URL(apiBase || 'http://localhost:8000', 'http://localhost:5173');
    if (!['http:', 'https:'].includes(base.protocol)) throw new Error();
    base.pathname = base.pathname.replace(/\/+$/, '') + '/health';
    base.search = '';
    base.hash = '';
    const response = await fetch(base, { signal: AbortSignal.timeout(3000) });
    if (!response.ok || (await response.json()).status !== 'healthy') {
      warn('The API health endpoint did not report healthy');
      return;
    }
    console.log('[OK] FastAPI reports healthy');
  } catch {
    warn('Cannot read API health. Check VITE_API_URL and the backend process.');
  }
}

async function runHealthCheck() {
  console.log('AgriMart local configuration');
  const frontend = readEnv('frontend', error);
  const backend = readEnv('backend', warn);
  checkSettings(frontend, publicRequired, error);
  checkSettings(backend, serverRequired, warn);
  for (const name of Object.keys(frontend)) {
    if (!publicNames.includes(name)) warn('Unexpected frontend setting: ' + name + '. Check for private values.');
  }
  if (frontend.VITE_SUPABASE_URL && backend.SUPABASE_URL &&
      frontend.VITE_SUPABASE_URL.replace(/\/+$/, '') !== backend.SUPABASE_URL.replace(/\/+$/, '')) {
    warn('Frontend and backend point to different Supabase projects');
  }

  if (!fs.existsSync(path.join(root, 'frontend', 'node_modules'))) {
    error('Frontend dependencies missing. See docs/START_HERE.md');
  } else {
    console.log('[OK] Frontend node_modules found');
  }
  if (!['venv', '.venv'].some(name => fs.existsSync(path.join(root, 'backend', name))) && !process.env.VIRTUAL_ENV) {
    warn('No backend virtual environment detected');
  } else {
    console.log('[OK] Python virtual environment found');
  }

  console.log('\nConnectivity');
  await checkSupabase(frontend.VITE_SUPABASE_URL);
  await checkBackend(frontend.VITE_API_URL);
  console.log('\nSummary:', issues, 'error(s),', warnings, 'warning(s)');
  if (issues || warnings) console.log('See docs/TROUBLESHOOTING.md for next steps.');
}

runHealthCheck().catch(() => {
  error('Diagnostics could not complete. Check access to the local environment files.');
  process.exitCode = 1;
});
