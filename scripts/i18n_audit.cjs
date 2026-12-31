// Audit locale parity: missing keys, untranslated values, placeholder mismatches.
const fs = require('fs')
const path = require('path')

const langs = ['en', 'hi', 'kn']
const ns = ['common', 'farmer', 'buyer', 'admin', 'landing', 'data']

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
for (const l of langs) {
  tables[l] = {}
  for (const n of ns) {
    const f = flat(JSON.parse(fs.readFileSync(path.join('src/i18n/locales', l, n + '.json'), 'utf8')))
    for (const k in f) tables[l][n + ':' + k] = f[k]
  }
}

const keys = Object.keys(tables.en)
console.log('EN keys:', keys.length)

function ph(s) {
  const m = String(s).match(/\{\{[^}]+\}\}/g)
  return m ? m.slice().sort().join(',') : ''
}

for (const l of ['hi', 'kn']) {
  const miss = keys.filter(k => !(k in tables[l]))
  console.log('\n== ' + l + ': missing keys (' + miss.length + ') ==')
  miss.forEach(k => console.log('  ' + k))
  const same = keys.filter(k => k in tables[l] && String(tables[l][k]) === String(tables.en[k]) && /[a-zA-Z]{3}/.test(String(tables.en[k])))
  console.log('== ' + l + ': values identical to EN (' + same.length + ') ==')
  same.forEach(k => console.log('  ' + k + ' = ' + String(tables.en[k]).slice(0, 80)))
  const bad = keys.filter(k => k in tables[l] && ph(tables[l][k]) !== ph(tables.en[k]))
  console.log('== ' + l + ': placeholder mismatch (' + bad.length + ') ==')
  bad.forEach(k => console.log('  ' + k + ' EN:[' + ph(tables.en[k]) + '] ' + l + ':[' + ph(tables[l][k]) + ']'))
}
