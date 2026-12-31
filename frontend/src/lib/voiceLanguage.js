import { findDistrict, parseListingDetails } from './voiceCommands.js'

export const LANG_BCP47 = { en: 'en-IN', hi: 'hi-IN', kn: 'kn-IN' }

export function matchingVoices(voices, language) {
  return voices.filter(voice => voice.lang.toLowerCase().split(/[-_]/)[0] === language)
}

export function normalizeSpeech(text) {
  return text.normalize('NFC').replace(/[०-९೦-೯]/g, digit => String(digit.charCodeAt(0) - (digit >= '೦' ? 0xce6 : 0x966)))
    .replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\s+/g, ' ').trim()
}

export function preferredVoice(voices, language) {
  const tag = voice => voice.lang.toLowerCase().replace('_', '-')
  const exact = voices.filter(voice => tag(voice) === LANG_BCP47[language].toLowerCase())
  return exact.find(voice => /natural|neural/i.test(voice.name)) || exact[0]
    || voices.find(voice => tag(voice).split('-')[0] === language)
}

export function recognitionText(results) {
  const parts = Array.from(results, result => result[0].transcript.trim())
  return { text: parts.join(' ').trim(), final: Array.from(results).every(result => result.isFinal) }
}

// Canonical district spellings for the voice fallback payload; keys are the
// lower-cased variants findDistrict may return.
const FALLBACK_DISTRICTS = {
  'bangalore urban': 'Bangalore Urban', 'bangalore rural': 'Bangalore Rural',
  bangalore: 'Bangalore Urban', bengaluru: 'Bangalore Urban', banglore: 'Bangalore Urban',
  banglooru: 'Bangalore Urban', bengalooru: 'Bangalore Urban', 'ಬೆಂಗಳೂರು': 'Bangalore Urban',
  'बेंगलुरु': 'Bangalore Urban',
  mysore: 'Mysore', mysuru: 'Mysore', maisuru: 'Mysore', 'ಮೈಸೂರು': 'Mysore', 'मैसूर': 'Mysore',
  hubli: 'Hubli', hubballi: 'Hubli', 'ಹುಬ್ಬಳ್ಳಿ': 'Hubli', 'हुबली': 'Hubli',
  dharwad: 'Dharwad', 'ಧಾರವಾಡ': 'Dharwad', 'धारवाड़': 'Dharwad',
  mangalore: 'Mangalore', mangaluru: 'Mangalore', 'ಮಂಗಳೂರು': 'Mangalore', 'मैंगलोर': 'Mangalore',
  belgaum: 'Belgaum', belagavi: 'Belgaum', 'ಬೆಳಗಾವಿ': 'Belgaum', 'बेलगाम': 'Belgaum',
  kolar: 'Kolar', 'ಕೋಲಾರ': 'Kolar',
  tumkur: 'Tumkur', tumakuru: 'Tumkur', 'ತುಮಕೂರು': 'Tumkur',
  mandya: 'Mandya', 'ಮಂಡ್ಯ': 'Mandya',
  hassan: 'Hassan', 'ಹಾಸನ': 'Hassan',
  raichur: 'Raichur', 'ರಾಯಚೂರು': 'Raichur',
  bellary: 'Bellary', ballari: 'Bellary', 'ಬಳ್ಳಾರಿ': 'Bellary',
  kalaburagi: 'Kalaburagi', gulbarga: 'Kalaburagi', 'ಕಲಬುರ್ಗಿ': 'Kalaburagi',
  shivamogga: 'Shivamogga', 'ಶಿವಮೊಗ್ಗ': 'Shivamogga',
  vijayapura: 'Vijayapura', bijapur: 'Vijayapura', 'ವಿಜಯಪುರ': 'Vijayapura',
  davanagere: 'Davanagere', chitradurga: 'Chitradurga',
}

export function parseListingOfflineFallback(text, defaultDistrict = 'Bangalore Urban') {
  const normalized = normalizeSpeech(text)
  if (!normalized) return null
  // Shared accent-robust parser (voiceCommands): crop, quantity and price
  // must all be present — incomplete speech never becomes an invented listing.
  const { crop, quantityKg, pricePerKg } = parseListingDetails(normalized)
  if (!crop || !(quantityKg > 0) || !(pricePerKg > 0)) return null
  const found = findDistrict(normalized)
  const district = FALLBACK_DISTRICTS[(found || '').toLowerCase()] || found || defaultDistrict
  return { crop_type: crop, quantity_kg: quantityKg, price_per_kg: pricePerKg, district }
}
