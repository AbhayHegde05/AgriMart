import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  localeForLanguage,
  formatLocalizedNumber,
  formatLocalizedDate,
  toNativeDigits,
  localizeDigitsPostProcessor,
} from '../src/lib/i18nData.js'

test('locale tags request native numbering systems for hi and kn', () => {
  assert.equal(localeForLanguage('hi'), 'hi-IN-u-nu-deva')
  assert.equal(localeForLanguage('hi-IN'), 'hi-IN-u-nu-deva')
  assert.equal(localeForLanguage('kn'), 'kn-IN-u-nu-knda')
  assert.equal(localeForLanguage('kn-IN'), 'kn-IN-u-nu-knda')
  assert.equal(localeForLanguage('en'), 'en-IN')
  assert.equal(localeForLanguage(undefined), 'en-IN')
})

test('localized numbers use native digits and Indian grouping', () => {
  assert.equal(formatLocalizedNumber(123456, 'en'), '1,23,456')
  assert.equal(formatLocalizedNumber(123456, 'hi'), '१,२३,४५६')
  assert.equal(formatLocalizedNumber(28, 'hi'), '२८')
  assert.equal(formatLocalizedNumber('30', 'kn'), '೩೦')
  const kn = formatLocalizedNumber(123456, 'kn')
  assert.ok(!/[0-9]/.test(kn), `expected only native digits, got ${kn}`)
  assert.equal(kn.replace(/[^೦-೯]/g, ''), '೧೨೩೪೫೬')
})

test('localized dates keep native digits for hi and kn', () => {
  const date = new Date(Date.UTC(2024, 4, 6))
  const en = formatLocalizedDate(date, 'en')
  const hi = formatLocalizedDate(date, 'hi')
  const kn = formatLocalizedDate(date, 'kn')
  assert.ok(/2024/.test(en))
  assert.ok(!/[0-9]/.test(hi), `expected only native digits, got ${hi}`)
  assert.ok(!/[0-9]/.test(kn), `expected only native digits, got ${kn}`)
})

test('toNativeDigits rewrites ASCII digits only in the target script', () => {
  assert.equal(toNativeDigits('Order #ord-102 for 25 kg', 'hi'), 'Order #ord-१०२ for २५ kg')
  assert.equal(toNativeDigits('Order #ord-102 for 25 kg', 'kn'), 'Order #ord-೧೦೨ for ೨೫ kg')
  assert.equal(toNativeDigits('Order #ord-102 for 25 kg', 'en'), 'Order #ord-102 for 25 kg')
  assert.equal(toNativeDigits('no digits here', 'hi'), 'no digits here')
})

test('post-processor localizes digits using the translator language', () => {
  const hi = { language: 'hi-IN', languages: ['hi-IN'] }
  const kn = { language: 'kn', languages: ['kn'] }
  const en = { language: 'en', languages: ['en'] }
  assert.equal(localizeDigitsPostProcessor('5 दिन पहले', 'x', {}, hi), '५ दिन पहले')
  assert.equal(localizeDigitsPostProcessor('250 kg', 'x', {}, kn), '೨೫೦ kg')
  assert.equal(localizeDigitsPostProcessor('5 days ago', 'x', {}, en), '5 days ago')
  assert.equal(localizeDigitsPostProcessor('250 kg', 'x', {}, undefined), '250 kg')
})

