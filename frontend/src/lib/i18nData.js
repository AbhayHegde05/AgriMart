// Helpers for translating data values (crops, districts, buyer types, dates)
// while keeping stored/raw values unchanged for API and database compatibility.

export function toDataKey(value) {
  if (typeof value !== 'string') return ''
  return value
    .trim()
    .toLowerCase()
    .replace(/[()/]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

function translateFrom(t, group, value) {
  if (value === null || value === undefined || value === '') return value
  if (typeof value !== 'string') return value
  const key = `${group}.${toDataKey(value)}`
  return t(key, { defaultValue: value })
}

export function translateCrop(t, value) {
  if (value === null || value === undefined || value === '') return value
  if (typeof value !== 'string') return value

  const direct = translateFrom(t, 'crops', value)
  if (direct !== value) return direct

  // Translate the base crop inside strings like "Tomato (Grade A)" or "Rice - Sona"
  const match = value.match(/^(.+?)\s*(\(.+\))$/)
  if (match) {
    const base = translateFrom(t, 'crops', match[1])
    if (base !== match[1]) {
      return `${base} ${match[2]}`
    }
  }
  return value
}

export function translateDistrict(t, value) {
  return translateFrom(t, 'districts', value)
}

export function translateBuyerType(t, value) {
  return translateFrom(t, 'buyerTypes', value)
}

export function translateDataValue(t, group, value) {
  return translateFrom(t, group, value)
}

export function translateListingDescription(t, id, value) {
  if (!value) return value
  if (!id) return value
  const key = `listingDescriptions.${toDataKey(String(id))}`
  return t(key, { defaultValue: value })
}
// Translates backend AI diagnosis strings for the known sample crops by
// looking up the diseaseSamples entries in the data namespace. Live Gemini
// responses in other wording fall back to the returned English text.
function sampleKeyFor(cropKey) {
  return toDataKey(String(cropKey || ''))
}
export function translateDiseaseIssue(t, cropKey, value) {
  return t(`diseaseSamples.${sampleKeyFor(cropKey)}.issue`, { defaultValue: value })
}
export function translateDiseaseAction(t, cropKey, value) {
  return t(`diseaseSamples.${sampleKeyFor(cropKey)}.action`, { defaultValue: value })
}
export function translateDiseaseCause(t, cropKey, index, value) {
  return t(`diseaseSamples.${sampleKeyFor(cropKey)}.causes.${index}`, { defaultValue: value })
}

export function translateHarvestDate(t, value) {
  if (typeof value !== 'string') return value
  const trimmed = value.trim()
  if (trimmed === 'Yesterday') return t('harvest.yesterday', { defaultValue: value })
  const daysAgo = trimmed.match(/^(\d+)\s+days?\s+ago$/i)
  if (daysAgo) {
    return t('harvest.daysAgo', { count: formatLocalizedNumber(daysAgo[1], t?.i18n?.language), defaultValue: value })
  }
  const todayAt = trimmed.match(/^Today,\s*(.+)$/i)
  if (todayAt) {
    return t('harvest.todayAt', { time: formatLocalizedClock(todayAt[1], t?.i18n?.language), defaultValue: value })
  }
  return value
}

// Locale tags request the native numbering system (Devanagari for Hindi,
// Kannada for Kannada) so Intl-formatted numbers use native digits.
export function localeForLanguage(language) {
  const code = (language || 'en').split(/[-_]/)[0]
  if (code === 'hi') return 'hi-IN-u-nu-deva'
  if (code === 'kn') return 'kn-IN-u-nu-knda'
  return 'en-IN'
}
// Converts a 12-hour clock string like "05:30 PM" into a locale-formatted
// time for the active language (Devanagari or Kannada digits where applicable).
export function formatLocalizedClock(value, language) {
  if (typeof value !== 'string') return value
  const match = value.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i)
  if (!match) return value
  const now = new Date()
  const date = new Date(now.getFullYear(), now.getMonth(), now.getDate(),
    Number(match[1]) % 12 + (match[3].toUpperCase() === 'PM' ? 12 : 0), Number(match[2]))
  return date.toLocaleTimeString(localeForLanguage(language), { hour: '2-digit', minute: '2-digit' })
}

export function formatLocalizedDate(value, language) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(localeForLanguage(language))
}

export function formatLocalizedNumber(value, language, options = {}) {
  const num = Number(value)
  if (Number.isNaN(num)) return String(value ?? '')
  return num.toLocaleString(localeForLanguage(language), options)
}

// Native digit maps for languages whose script uses non-Latin digits.
const NATIVE_DIGITS = {
  hi: '०१२३४५६७८९',
  kn: '೦೧೨೩೪೫೬೭೮೯',
}

export function languageForDigits(language) {
  const code = String(language || '').split(/[-_]/)[0]
  return NATIVE_DIGITS[code] ? code : null
}

// Rewrites ASCII digits in any string (translation text, interpolated values,
// identifiers shown to users) into the native digits of the active language.
export function toNativeDigits(value, language) {
  const code = languageForDigits(language)
  if (!code || typeof value !== 'string') return value
  const digits = NATIVE_DIGITS[code]
  return value.replace(/[0-9]/g, (d) => digits[Number(d)])
}

// i18next post-processor applied to every translated string so digits inside
// translations and interpolations follow the selected language's script too.
export function localizeDigitsPostProcessor(value, _key, _options, translator) {
  const language = translator?.language ?? translator?.languages?.[0]
  return toNativeDigits(String(value ?? ''), language)
}
