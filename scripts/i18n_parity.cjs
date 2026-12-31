#!/usr/bin/env node
// i18n parity gate: every English key must exist in hi/kn for every
// namespace (missing keys render English in Hindi/Kannada UI).
// Run from the frontend directory: node ../scripts/i18n_parity.cjs
const fs = require('fs')
const path = require('path')

const BASE = path.join(process.cwd(), 'src', 'i18n', 'locales')
const NAMESPACES = ['common', 'farmer', 'buyer', 'admin', 'landing', 'data']

function flatten(obj, prefix = '', out = {}) {
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object' && !Array.isArray(value)) flatten(value, full, out)
    else out[full] = value
  }
  return out
}

let failures = 0
for (const ns of NAMESPACES) {
  const enPath = path.join(BASE, 'en', `${ns}.json`)
  const en = flatten(JSON.parse(fs.readFileSync(enPath, 'utf8').replace(/^\uFEFF/, '')))
  for (const lang of ['hi', 'kn']) {
    const other = flatten(JSON.parse(fs.readFileSync(path.join(BASE, lang, `${ns}.json`), 'utf8').replace(/^\uFEFF/, '')))
    for (const key of Object.keys(en)) {
      if (!(key in other)) {
        console.log(`missing ${lang} ${ns}:${key}`)
        failures++
      }
    }
  }
}

if (failures > 0) {
  console.log(`\ni18n parity: ${failures} missing key(s)`)
  process.exit(1)
}
console.log('i18n parity: all en keys present in hi/kn for all namespaces')
