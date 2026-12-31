// Check that every literal translation key used in src exists in the locale tables.
// Resolves namespaces per file: useTranslation(['a','b']), useTranslation('ns'),
// and alias bindings like `const { t: td } = useTranslation('data')`.
const fs = require('fs')
const path = require('path')

const nsAll = ['common', 'farmer', 'buyer', 'admin', 'landing', 'data']

function flat(o, p = '') {
  const r = {}
  for (const k in o) {
    const v = o[k]
    const key = p ? p + '.' + k : k
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(r, flat(v, key))
    else r[key] = v
  }
  return r
}

const tables = {}
for (const n of nsAll) {
  const f = flat(JSON.parse(fs.readFileSync(path.join('src/i18n/locales/en', n + '.json'), 'utf8')))
  for (const k in f) tables[n + ':' + k] = true
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === 'local-sequence' || e.name === 'motion') continue
      walk(p, out)
    } else if (/\.(jsx|js)$/.test(e.name)) out.push(p)
  }
  return out
}

const missing = new Map()
for (const f of walk('src')) {
  const src = fs.readFileSync(f, 'utf8')

  // alias -> list of namespaces bound by useTranslation calls in this file
  const aliasNs = new Map() // alias name -> ns[]
  for (const m of src.matchAll(/useTranslation\(\s*(\[[^\]]*\]|['"][a-z]+['"])/g)) {
    const arg = m[1]
    const list = arg.startsWith('[')
      ? [...arg.matchAll(/['"`]([a-z]+)['"`]/g)].map(x => x[1])
      : [arg.replace(/['"`]/g, '')]
    // find the destructuring alias on the same or preceding line
    const upto = src.slice(0, m.index)
    const lines = upto.split('\n')
    const decl = /const\s*\{\s*t(?::\s*([A-Za-z_$][\w$]*))?\s*\}\s*=\s*useTranslation/.exec(lines[lines.length - 1])
    const alias = decl ? (decl[1] || 't') : 't'
    aliasNs.set(alias, [...(aliasNs.get(alias) || []), ...list])
  }

  const re = /\b([A-Za-z_$][\w$]*)\(\s*(['"`])((?:(?!\2).)+)\2/g
  let m
  while ((m = re.exec(src))) {
    const alias = m[1]
    const bound = aliasNs.get(alias)
    if (!bound) continue // not a translation call
    let key = m[3]
    if (key.includes('${')) continue
    let nsNames = null
    if (key.includes(':')) {
      const parts = key.split(':')
      nsNames = [parts[0]]
      key = parts.slice(1).join(':')
    }
    if (!/^[A-Za-z0-9_.\-]+$/.test(key)) continue
    const candidates = nsNames || bound
    if (!candidates.some(n => tables[n + ':' + key])) {
      const full = (candidates.length === 1 ? candidates[0] : '(' + candidates.join('|') + ')') + ':' + key
      if (!missing.has(full)) missing.set(full, [])
      if (missing.get(full).length < 3) missing.get(full).push(path.relative('src', f))
    }
  }
}
const sorted = [...missing.keys()].sort()
console.log('missing keys used in code:', sorted.length)
for (const k of sorted) console.log('  ' + k + '   <- ' + missing.get(k).join(', '))
