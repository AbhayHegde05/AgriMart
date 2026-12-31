// Voice agent command parser (pure, unit-tested).
//
// Turns a spoken/text utterance in English, Hindi or Kannada into a
// structured app action for AgriAssistant to execute:
// navigate, search the market, create a listing (farmer), add to cart
// (buyer), market price lookup, language switch, or help. Anything not
// matched returns null so the caller falls through to the chat assistant.

const DIGIT_MAP = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  '೦': '0', '೧': '1', '೨': '2', '೩': '3', '೪': '4', '೫': '5', '೬': '6', '೭': '7', '೮': '8', '೯': '9',
}

export function toLatinDigits(text) {
  // NFC so Kannada/Hindi conjuncts match aliases regardless of how the
  // speech recognizer composed them; ZWJ/ZWNJ are dropped for the same reason.
  let out = String(text || '').normalize('NFC').replace(/[\u200C\u200D]/g, '').replace(/[०-९೦-೯]/g, (d) => DIGIT_MAP[d])
  // Strip thousand separators ("1,200", "1,20,000") without touching decimals.
  for (let i = 0; i < 3; i++) out = out.replace(/(\d),(?=\d{2,3}(?:\D|$))/g, '$1')
  return out
}

// --- Accent-robust matching -------------------------------------------------
// Speech recognizers tuned for one accent mangle words spoken in another:
// English listeners hear Kannada as Latin transliteration ("eerulli serisi,
// bele 32") and Kannada/Hindi listeners bend English ("inventary",
// "killogram", "tomatto"). Exact substring matching misses all of those, so
// Latin words are compared by a pronunciation key (long/short vowels folded,
// doubled letters collapsed, ph/th/sh/v/w/z equivalences) plus a small
// edit-distance tolerance. Indic-script words keep exact substring matching
// against stem aliases, which covers Kannada/Hindi verb inflections.
function stripDiacritics(w) {
  return String(w).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

export function phoneticKey(word) {
  let w = stripDiacritics(String(word || '').toLowerCase()).replace(/[^a-z]/g, '')
  if (!w) return ''
  w = w.replace(/ph/g, 'f').replace(/gh/g, 'g').replace(/kh/g, 'k')
    .replace(/bh/g, 'b').replace(/dh/g, 'd').replace(/th/g, 't')
    .replace(/jh/g, 'j').replace(/sh/g, 's').replace(/ch/g, 'c')
    .replace(/z/g, 'j').replace(/qu/g, 'kw')
  w = w.replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/aa/g, 'a')
    .replace(/ai/g, 'e')
  w = w.replace(/c/g, 'k').replace(/v/g, 'b').replace(/w/g, 'b')
    .replace(/y/g, 'i')
  w = w.replace(/(.)\1+/g, '$1')
  if (w.length > 3) w = w.replace(/e$/, '')
  if (w.length > 5) w = w.replace(/(vannu|annu|alli|ige)$/, '')
  if (w.length > 4 && w.endsWith('s')) w = w.slice(0, -1)
  return w
}

function editDistance(a, b) {
  if (a === b) return 0
  const m = a.length
  const n = b.length
  if (Math.abs(m - n) > 2) return 99
  let prev = Array.from({ length: n + 1 }, (_, i) => i)
  for (let i = 1; i <= m; i++) {
    const cur = [i]
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[n]
}

function tokenMatchesKey(tokenKey, targetKey) {
  if (!tokenKey || !targetKey) return false
  if (tokenKey === targetKey) return true
  const min = Math.min(tokenKey.length, targetKey.length)
  const max = Math.max(tokenKey.length, targetKey.length)
  if (min < 4) return false
  if (editDistance(tokenKey, targetKey) <= (max >= 7 ? 2 : 1)) return true
  // Inflected form of the target ("selling" for "sell"-like stems of 5+ letters).
  if (targetKey.length >= 5
    && (tokenKey.startsWith(targetKey) || targetKey.startsWith(tokenKey))
    && Math.abs(tokenKey.length - targetKey.length) <= 3) return true
  return false
}

function latinTokens(text) {
  return stripDiacritics(String(text).toLowerCase()).match(/[a-z]+/g) || []
}

// Tokens for number parsing: keep Indic words/digits too, unlike latinTokens.
// \p{M} (combining marks) must be kept: Devanagari vowel signs/halant and
// Kannada vowel signs are marks, so splitting on letters only would shred
// e.g. "पचास" -> ["पच","स"] and "ಕ್ವಿಂಟಾಲ್" -> single consonants.
function allTokens(text) {
  // Split on non-letter/non-mark/non-digit, but first separate ₹ from adjacent digits
  // so "₹20" becomes ["₹", "20"] and the currency symbol isn't lost.
  const normalized = String(text).replace(/₹(\d)/g, '₹ $1').replace(/(\d)₹/g, '$1 ₹')
  return normalized.split(/[^\p{L}\p{M}\p{N}₹]+/u).filter(Boolean)
}

function phraseMatchesTokens(tokens, phrase) {
  const pKeys = latinTokens(phrase).map(phoneticKey).filter(Boolean)
  if (!pKeys.length) return false
  const tKeys = tokens.map(phoneticKey)
  if (pKeys.length === 1) return tKeys.some((k) => tokenMatchesKey(k, pKeys[0]))
  // Consecutive match, allowing one filler word between phrase words
  // ("add this to inventory" for the phrase "add inventory").
  for (let i = 0; i < tKeys.length; i++) {
    if (!tokenMatchesKey(tKeys[i], pKeys[0])) continue
    let j = i + 1
    let ok = true
    for (let p = 1; p < pKeys.length; p++) {
      if (j < tKeys.length && tokenMatchesKey(tKeys[j], pKeys[p])) { j++ }
      else if (j + 1 < tKeys.length && tokenMatchesKey(tKeys[j + 1], pKeys[p])) { j += 2 }
      else { ok = false; break }
    }
    if (ok) return true
  }
  return false
}

const has = (text, words) => words.some((w) => text.includes(w.replace(/[\u200C\u200D]/g, '')))

// Accent-tolerant version of has(): Indic phrases match as substrings
// (stems cover inflections), Latin phrases match token-by-token under
// pronunciation keys so "inventary"/"tomatto"/"seerisi" still match.
function hasAny(text, phrases) {
  const tokens = latinTokens(text)
  return phrases.some((p) => {
    if (/[^\x00-\x7F]/.test(p)) return has(text, [p])
    return phraseMatchesTokens(tokens, p)
  })
}

// Aliases cover the three scripts plus Latin transliterations (Kanglish /
// Hinglish) farmers produce with an English-accent recognizer, and common
// recognizer misspellings are absorbed by the phonetic token matching.
const CROPS = [
  ['Tomato', ['tomato', 'tamatar', 'टमाटर', 'ಟೊಮ್ಯಾಟೊ', 'ಟೊಮಾಟೊ', 'ಟೊಮೆಟೊ', 'ಟೊಮೇಟೊ', 'ಟೊಮ್ಯಾಟೋ']],
  ['Onion', ['onion', 'eerulli', 'irulli', 'pyaaz', 'pyaz', 'प्याज़', 'प्याज', '\u0C88\u0CB0\u0CC1\u0CB3\u0CCD\u0CB3\u0CBF']],
  ['Potato', ['potato', 'aloo', 'aalu', 'aalugadde', 'आलू', 'ಆಲೂಗಡ್ಡೆ']],
  ['Wheat', ['wheat', 'gehun', 'गेहूं', 'गेहूँ', 'ಗೋಧಿ']],
  ['Rice', ['rice', 'akki', 'bhatta', 'chawal', 'चावल', 'धान', 'ಭತ್ತ', 'ಅಕ್ಕಿ']],
  ['Maize', ['maize', 'corn', 'mekkejola', 'makkejola', 'मक्का', 'ಜೋಳ', 'ಮೆಕ್ಕೆಜೋಳ']],
  ['Chilli', ['chilli', 'menasinakaayi', 'menasu', 'mirchi', 'मिर्च', 'ಕೆಂಪುಮೆಣಸು', 'ಮೆಣಸಿನಕಾಯಿ']],
  ['Mango', ['mango', 'maavu', 'aam', 'आम', 'ಮಾವಿನಹಣ್ಣು', 'ಮಾವು']],
  ['Banana', ['banana', 'baalehannu', 'balehannu', 'kela', 'केला', 'ಬಾಳೆಹಣ್ಣು']],
  ['Groundnut', ['groundnut', 'peanut', 'kadalekaayi', 'kadlekaayi', 'मूंगफली', 'ಕಡಲೆಕಾಯಿ']],
  ['Cotton', ['cotton', 'hatti', 'hathi', 'कपास', 'ಹತ್ತಿ']],
  ['Soybean', ['soybean', 'सोयाबीन', 'ಸೋಯಾಬೀನ್']],
  ['Sugarcane', ['sugarcane', 'sugar cane', 'kabbu', 'गन्ना', 'ईख', 'ಕಬ್ಬು']],
  ['Turmeric', ['turmeric', 'arishina', 'haldi', 'हल्दी', 'ಅರಿಶಿನ']],
  ['Ginger', ['ginger', 'shunti', 'adrak', 'अदरक', 'ಶುಂಠಿ']],
  ['Ragi', ['ragi', 'nachni', 'ರಾಗಿ']],
  ['Coconut', ['coconut', 'kobbari', 'nariyal', 'नारियल', 'ತೆಂಗಿನಕಾಯಿ']],
  ['Brinjal', ['brinjal', 'eggplant', 'badnekayi', 'baingan', 'बैंगन', 'ಬದನೆಕಾಯಿ']],
  ['Okra', ['okra', 'bendekayi', 'bhindi', 'lady finger', 'भिंडी', 'ಬೆಂಡೆಕಾಯಿ']],
  ['Cabbage', ['cabbage', 'elekosu', 'एलेकोसु', 'ಎಲೆಕೋಸು']],
  ['Carrot', ['carrot', 'gajjari', 'gajar', 'गाजर', 'ಗಜ್ಜರಿ']],
  ['Pumpkin', ['pumpkin', 'kumbalakaayi', 'kaddu', 'कद्दू', 'ಕುಂಬಳಕಾಯಿ']],
]

export function findCrop(text) {
  const lower = toLatinDigits(text).toLowerCase()
  for (const [canonical, aliases] of CROPS) {
    if (aliases.some((a) => /[^\x00-\x7F]/.test(a) && has(lower, [a]))) return canonical
  }
  // Latin aliases match token-wise, but unit/currency/number tokens are not
  // crops: without this, "kilo" fuzzy-matches "chilli" (keys kilo/kili).
  // A token that exactly equals a crop alias key is always kept.
  const cropKeys = new Set(
    CROPS.flatMap(([, aliases]) => aliases.filter((a) => !/\s/.test(a)).map((a) => phoneticKey(a))),
  )
  const tokens = latinTokens(lower).filter(
    (tok) => cropKeys.has(phoneticKey(tok))
      || (unitMultiplier(tok) == null && !isCurrencyToken(tok) && !numberWordKind(tok)),
  )
  for (const [canonical, aliases] of CROPS) {
    if (aliases.some((a) => !/[^\x00-\x7F]/.test(a) && phraseMatchesTokens(tokens, a))) return canonical
  }
  return null
}

const DISTRICTS = [
  'Bangalore Urban', 'Bangalore Rural', 'Bengaluru', 'Mysore', 'Mysuru', 'Kolar', 'Tumkur',
  'Mandya', 'Hassan', 'Hubli', 'Dharwad', 'Belgaum', 'Raichur', 'Bellary', 'Nashik',
  'Pune', 'Mumbai', 'Nagpur', 'Indore', 'Bhopal', 'Jaipur', 'Delhi', 'Surat', 'Ahmedabad',
  'Ludhiana', 'Amritsar', 'Lucknow', 'Kanpur', 'Patna', 'Hyderabad', 'Chennai', 'Kochi',
  'Banglore', 'Banglooru', 'Bengalooru', 'Hubballi', 'Mangalore', 'Mangaluru', 'Belagavi',
  'Kalaburagi', 'Gulbarga', 'Ballari', 'Tumakuru', 'Maisuru', 'Shivamogga', 'Vijayapura',
  'Bijapur', 'Davanagere', 'Chitradurga',
  'ಬೆಂಗಳೂರು', 'ಮೈಸೂರು', 'ಹುಬ್ಬಳ್ಳಿ', 'ಮಂಗಳೂರು', 'ಬೆಳಗಾವಿ', 'ಕಲಬುರ್ಗಿ', 'ಬಳ್ಳಾರಿ',
  'ತುಮಕೂರು', 'ಕೋಲಾರ', 'ಮಂಡ್ಯ', 'ಹಾಸನ', 'ಧಾರವಾಡ', 'ರಾಯಚೂರು', 'ಶಿವಮೊಗ್ಗ',
]

export function findDistrict(text) {
  const lower = toLatinDigits(text).toLowerCase()
  const exact = DISTRICTS.find((d) => lower.includes(d.toLowerCase()))
  if (exact) return exact
  // Accent misspellings: "Banglore"/"Maisuru" style tokens vs canonical names.
  const tokens = latinTokens(lower)
  return DISTRICTS.find((d) => /^[a-z ]+$/.test(d) && phraseMatchesTokens(tokens, d)) || null
}

// Spoken numbers in English, Hindi and Kannada — script forms plus the
// Latin transliterations an English-accent recognizer produces for them
// ("iruvattu aidu" = 25, "ek sau" style Hindi, ...). Keys are matched
// through phoneticKey, so accent spellings ("tweny", "nooru"/"nuru") fold in.
const LATIN_NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhah: 6, saat: 7,
  aath: 8, nau: 9, dus: 10, gyarah: 11, baarah: 12, terah: 13, chaudah: 14, pandrah: 15,
  solah: 16, satrah: 17, atharah: 18, unnis: 19, bees: 20, tees: 30, chalees: 40,
  pachaas: 50, assi: 80, nabbe: 90,
  // Hindi compounds (single words, unlike English tens+ones).
  ikkis: 21, baais: 22, teis: 23, chaubis: 24, pachis: 25, pacchis: 25, chhabis: 26,
  chhabbis: 26, sattais: 27, atthais: 28, untis: 29,
  iktis: 31, iktees: 31, battis: 32, taintis: 33, chauntis: 34, paintis: 35, chhattis: 36,
  saintis: 37, adtis: 38, untalis: 39, unchaalis: 39,
  iktalis: 41, bayalis: 42, chaulis: 44, paintalis: 45, paintalees: 45, chaalis: 40,
  ikyavan: 51, pachpan: 55, painsath: 65, paensath: 65,
  pachhattar: 75, pachasi: 85, pachanabe: 95, ikyanabbe: 91,
  ondu: 1, onnu: 1, eradu: 2, rendu: 2, mooru: 3, naalku: 4, naalu: 4, aidu: 5, aru: 6,
  elu: 7, entu: 8, ombattu: 9, hattu: 10, hannodu: 11, hanniradu: 12, hadimooru: 13,
  hadinaalku: 14, hadinaidu: 15, hadinaru: 16, hadinelu: 17, hadinentu: 18,
  hatombattu: 19, iruvattu: 20, iruvattondu: 21, moovattu: 30, nalvattu: 40,
  nalpathu: 40, aivattu: 50, aruvattu: 60, eluvattu: 70, embattu: 80, thombattu: 90,
  // Kannada compounds spoken as one joined word by Latin recognizers.
  iruvathaidu: 25, iruvataidu: 25, moovathaidu: 35, moovataidu: 35,
  nalvathaidu: 45, nalvataidu: 45, aivathaidu: 55, aivataidu: 55,
  innoru: 200, munnuru: 300, nalnuru: 400, ainuru: 500, aidunuru: 500,
}
const INDIC_NUMBER_WORDS = {
  'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5, 'ಆರು': 6, 'ಏಳು': 7, 'ಎಂಟು': 8,
  'ಒಂಬತ್ತು': 9, 'ಹತ್ತು': 10, 'ಹನ್ನೊಂದು': 11, 'ಹನ್ನೆರಡು': 12, 'ಇಪ್ಪತ್ತು': 20, 'ಮೂವತ್ತು': 30,
  'ನಲವತ್ತು': 40, 'ಐವತ್ತು': 50, 'ಅರವತ್ತು': 60, 'ಎಪ್ಪತ್ತು': 70, 'ಎಂಭತ್ತು': 80, 'ತೊಂಬತ್ತು': 90,
  // Kannada compounds are single words (ಇಪ್ಪತ್ತೈದು = 25), unlike the tens+ones
  // split form; hundreds above 100 are also single words.
  'ಹದಿಮೂರು': 13, 'ಹದಿನಾಲ್ಕು': 14, 'ಹದಿನೈದು': 15, 'ಹದಿನಾರು': 16, 'ಹದಿನೇಳು': 17,
  'ಹದಿನೆಂಟು': 18, 'ಹತ್ತೊಂಬತ್ತು': 19,
  'ಇಪ್ಪತ್ತೊಂದು': 21, 'ಇಪ್ಪತ್ತೆರಡು': 22, 'ಇಪ್ಪತ್ತಮೂರು': 23, 'ಇಪ್ಪತ್ತನಾಲ್ಕು': 24,
  'ಇಪ್ಪತ್ತೈದು': 25, 'ಇಪ್ಪತ್ತಾರು': 26, 'ಇಪ್ಪತ್ತೇಳು': 27, 'ಇಪ್ಪತ್ತೆಂಟು': 28, 'ಇಪ್ಪತ್ತೊಂಬತ್ತು': 29,
  'ಮೂವತ್ತೊಂದು': 31, 'ಮೂವತ್ತೆರಡು': 32, 'ಮೂವತ್ತಮೂರು': 33, 'ಮೂವತ್ತನಾಲ್ಕು': 34,
  'ಮೂವತ್ತೈದು': 35, 'ಮೂವತ್ತಾರು': 36, 'ಮೂವತ್ತೇಳು': 37, 'ಮೂವತ್ತೆಂಟು': 38, 'ಮೂವತ್ತೊಂಬತ್ತು': 39,
  'ನಲವತ್ತೊಂದು': 41, 'ನಲವತ್ತೆರಡು': 42, 'ನಲವತ್ತಮೂರು': 43, 'ನಲವತ್ತನಾಲ್ಕು': 44,
  'ನಲವತ್ತೈದು': 45, 'ನಲವತ್ತಾರು': 46, 'ನಲವತ್ತೇಳು': 47, 'ನಲವತ್ತೆಂಟು': 48, 'ನಲವತ್ತೊಂಬತ್ತು': 49,
  'ಐವತ್ತೊಂದು': 51, 'ಐವತ್ತೆರಡು': 52, 'ಐವತ್ತಮೂರು': 53, 'ಐವತ್ತನಾಲ್ಕು': 54,
  'ಐವತ್ತೈದು': 55, 'ಐವತ್ತಾರು': 56, 'ಐವತ್ತೇಳು': 57, 'ಐವತ್ತೆಂಟು': 58, 'ಐವತ್ತೊಂಬತ್ತು': 59,
  'ಅರವತ್ತೊಂದು': 61, 'ಅರವತ್ತೈದು': 65, 'ಎಪ್ಪತ್ತೈದು': 75, 'ಎಂಭತ್ತೈದು': 85,
  'ತೊಂಬತ್ತೈದು': 95, 'ತೊಂಬತ್ತೊಂಬತ್ತು': 99,
  'ನೂರೈವತ್ತು': 150, 'ಇನ್ನೂರು': 200, 'ಮೂರುನೂರು': 300, 'ನಾಲ್ನೂರು': 400,
  'ಐನೂರು': 500, 'ಐದುನೂರು': 500, 'ಆರುನೂರು': 600, 'ಏಳುನೂರು': 700,
  'ಎಂಟುನೂರು': 800, 'ಒಂಬತ್ತುನೂರು': 900,
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9,
  'दस': 10, 'बीस': 20, 'तीस': 30, 'चालीस': 40, 'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90,
  // Hindi compounds are single words too (पच्चीस = 25, इक्यावन = 51).
  'ग्यारह': 11, 'बारह': 12, 'तेरह': 13, 'चौदह': 14, 'पंद्रह': 15, 'पन्द्रह': 15,
  'सोलह': 16, 'सत्रह': 17, 'अठारह': 18, 'उन्नीस': 19,
  'इक्कीस': 21, 'बाईस': 22, 'तेईस': 23, 'चौबीस': 24, 'पच्चीस': 25, 'छब्बीस': 26,
  'सत्ताईस': 27, 'अट्ठाईस': 28, 'उनतीस': 29,
  'इकतीस': 31, 'बत्तीस': 32, 'तैंतीस': 33, 'चौंतीस': 34, 'पैंतीस': 35, 'छत्तीस': 36,
  'सैंतीस': 37, 'अड़तीस': 38, 'उनतालीस': 39, 'उनचालीस': 39,
  'इकतालीस': 41, 'बयालीस': 42, 'तैंतालीस': 43, 'चौवालीस': 44, 'पैंतालीस': 45,
  'छियालीस': 46, 'सैंतालीस': 47, 'अड़तालीस': 48, 'उनचास': 49,
  'इक्यावन': 51, 'बावन': 52, 'तिरपन': 53, 'चौवन': 54, 'पचपन': 55, 'छप्पन': 56,
  'सत्तावन': 57, 'अठावन': 58, 'उनसठ': 59,
  'इकसठ': 61, 'बासठ': 62, 'तिरसठ': 63, 'चौंसठ': 64, 'पैंसठ': 65, 'छियासठ': 66,
  'सड़सठ': 67, 'अड़सठ': 68, 'उनहत्तर': 69,
  'इकहत्तर': 71, 'बहत्तर': 72, 'तिहत्तर': 73, 'चौहत्तर': 74, 'पचहत्तर': 75,
  'छिहत्तर': 76, 'सतहत्तर': 77, 'अठहत्तर': 78, 'उन्यासी': 79,
  'इक्यासी': 81, 'बयासी': 82, 'तिरासी': 83, 'चौरासी': 84, 'पचासी': 85, 'छियासी': 86,
  'सत्तासी': 87, 'अट्ठासी': 88, 'नवासी': 89,
  'इक्यानबे': 91, 'बानबे': 92, 'तिरानबे': 93, 'चौरानबे': 94, 'पचानबे': 95,
  'छियानबे': 96, 'सत्तानबे': 97, 'अट्ठानबे': 98, 'निन्यानबे': 99,
  'दोसौ': 200, 'तीनसौ': 300, 'चारसौ': 400, 'पाँचसौ': 500,
}
const HUNDRED_WORDS = ['hundred', 'sau', 'nooru', 'ನೂರು', 'सौ']
const THOUSAND_WORDS = ['thousand', 'hazaar', 'saayira', 'ಸಾವಿರ', 'हज़ार', 'हजार']
const PHONETIC_NUMBERS = Object.entries(LATIN_NUMBER_WORDS).map(([w, v]) => [phoneticKey(w), v])

// Common short words that must never be read as numbers via phonetic
// folding (Hindi "aath" = 8 folds to "at", English "at" is a preposition).
const NUMBER_STOPWORDS = new Set([
  'at', 'is', 'to', 'in', 'on', 'an', 'a', 'be', 'by', 'go', 'no', 'of', 'or', 'so',
  'up', 'us', 'we', 'the', 'and', 'for', 'per',
])

function numberWordKind(token) {
  if (Object.hasOwn(INDIC_NUMBER_WORDS, token)) return { type: 'value', value: INDIC_NUMBER_WORDS[token] }
  if (HUNDRED_WORDS.includes(token)) return { type: 'hundred' }
  if (THOUSAND_WORDS.includes(token)) return { type: 'thousand' }
  const raw = String(token).toLowerCase()
  if (Object.hasOwn(LATIN_NUMBER_WORDS, raw)) return { type: 'value', value: LATIN_NUMBER_WORDS[raw] }
  if (NUMBER_STOPWORDS.has(raw) || !/^[a-z]+$/i.test(token)) return null
  // Accent variants only: phonetic-key equality, never edit-distance fuzzy.
  // A 70-word number vocabulary fuzzy-matched against neighbouring crop
  // words ("tomatto") misreads amounts; recognizers spell common number
  // words correctly, accents only bend their pronunciation.
  const key = phoneticKey(token)
  if (key.length < 3) return null
  if (HUNDRED_WORDS.some((w) => phoneticKey(w) === key)) return { type: 'hundred' }
  if (THOUSAND_WORDS.some((w) => phoneticKey(w) === key)) return { type: 'thousand' }
  const hit = PHONETIC_NUMBERS.find(([k]) => k === key)
  return hit ? { type: 'value', value: hit[1] } : null
}

function parseNumberSequence(tokens) {
  let total = 0
  let current = 0
  let used = false
  for (const tok of tokens) {
    if (tok === 'and' || tok === 'ಮತ್ತು' || tok === 'और') continue
    const kind = numberWordKind(tok)
    if (!kind) return null
    if (kind.type === 'hundred') current = (current || 1) * 100
    else if (kind.type === 'thousand') { current = (current || 1) * 1000; total += current; current = 0 }
    else current += kind.value
    used = true
  }
  return used ? total + current : null
}

const isFiller = (tok) => ['and', 'ಮತ್ತು', 'और'].includes(tok)

function numberBefore(tokens, idx) {
  const slice = []
  for (let i = idx - 1; i >= 0; i--) {
    if (numberWordKind(tokens[i]) || (isFiller(tokens[i]) && slice.length)) slice.unshift(tokens[i])
    else break
  }
  return slice.length ? parseNumberSequence(slice) : null
}

function numberAfter(tokens, idx) {
  const slice = []
  for (let i = idx + 1; i < tokens.length; i++) {
    if (numberWordKind(tokens[i]) || (isFiller(tokens[i]) && slice.length)) slice.push(tokens[i])
    else if (/^(?:is|to|hai|है)$/.test(tokens[i])) continue
    else break
  }
  return slice.length ? parseNumberSequence(slice) : null
}

const UNIT_MULTIPLIERS = [
  ['kg', 1], ['kgs', 1], ['kilo', 1], ['kilos', 1], ['kilogram', 1], ['kilograms', 1],
  ['quintal', 100], ['quintals', 100], ['kwintal', 100], ['qtl', 100],
  ['ton', 1000], ['tons', 1000], ['tonne', 1000], ['tonnes', 1000],
]
const INDIC_UNITS = {
  'किलो': 1, 'किलोग्राम': 1, 'क्विंटल': 100, 'टन': 1000,
  'ಕಿಲೋ': 1, 'ಕೆಜಿ': 1, 'ಕಿಲೋಗ್ರಾಂ': 1, 'ಕ್ವಿಂಟಾಲ್': 100, 'ಕ್ವಿಂಟಲ್': 100, 'ಟನ್': 1000,
}

function unitMultiplier(token) {
  if (Object.hasOwn(INDIC_UNITS, token)) return INDIC_UNITS[token]
  if (!/^[a-z]+$/i.test(token)) return null
  const key = phoneticKey(token)
  const exact = UNIT_MULTIPLIERS.find(([w]) => phoneticKey(w) === key)
  if (exact) return exact[1]
  // Edit-distance tolerance only for longer keys: "kili" (chilli) is one
  // edit from "kilo" and must not be read as the unit.
  if (key.length < 5) return null
  const hit = UNIT_MULTIPLIERS.find(([w]) => phoneticKey(w).length >= 5 && tokenMatchesKey(key, phoneticKey(w)))
  return hit ? hit[1] : null
}

function quantityKg(text) {
  // No trailing \b: JS word boundaries do not fire after Devanagari/Kannada letters.
  const digit = text.match(/(\d+(?:\.\d+)?)\s*(kg|kgs|kilograms?|kilos?|killograms?|किलो|किलोग्राम|ಕಿಲೋ|ಕೆಜಿ|ಕಿಲೋಗ್ರಾಂ|quintals?|kwintals?|qtl|क्विंटल|ಕ್ವಿಂಟಾಲ್|ಕ್ವಿಂಟಲ್|tonnes?|tons?|टन|ಟನ್)/i)
  if (digit) {
    const n = Number(digit[1])
    const unit = digit[2].toLowerCase()
    if (/quintal|kwintal|qtl|क्विंटल|ಕ್ವಿಂಟಾ/.test(unit)) return n * 100
    if (/^ton|टन|ಟನ್/.test(unit)) return n * 1000
    return n
  }
  const tokens = allTokens(text)
  // Digit + accent-misspelled unit ("40 killoo"), incl. merged "40kg" tokens.
  for (let i = 0; i < tokens.length; i++) {
    const merged = tokens[i].match(/^(\d+(?:\.\d+)?)([a-z]+)$/i)
    if (merged) {
      const mult = unitMultiplier(merged[2])
      if (mult != null) return Number(merged[1]) * mult
    }
    if (/^\d+(?:\.\d+)?$/.test(tokens[i]) && i + 1 < tokens.length) {
      const mult = unitMultiplier(tokens[i + 1])
      if (mult != null) return Number(tokens[i]) * mult
    }
  }
  // Spoken number before a unit: "thirty five kg", "iruvattu aidu kilo".
  for (let i = 0; i < tokens.length; i++) {
    const mult = unitMultiplier(tokens[i])
    if (mult == null) continue
    const value = numberBefore(tokens, i)
    if (value != null) return value * mult
  }
  return null
}

const CURRENCY_WORDS = ['rs', 'rupees', 'rupee', 'rupayi', 'rupaayi', 'rupai', 'roopayi', 'rupay']

function isCurrencyToken(token) {
  if (token === '₹') return true
  if (token.startsWith('ರೂಪಾಯಿ') || token.startsWith('रुपये') || token.startsWith('रुपया')) return true
  if (!/^[a-z]+$/i.test(token)) return false
  return CURRENCY_WORDS.some((w) => tokenMatchesKey(phoneticKey(token), phoneticKey(w)))
}

function pricePerKg(text) {
  const patterns = [
    // digit before currency + optional per/kg: "20rs/kg", "20₹ per kg", "20 rupees per kg"
    /(\d+(?:\.\d+)?)\s*(?:rs\.?|rupees?|rupaye|rupayi|₹|रुपये|रूपए|ರೂಪಾಯಿ)\s*(?:per|for|prati|par|प्रति|ಪ್ರತಿ|ಪರ್)?\s*(?:kg|kilo|kilogram|किलो|ಕಿಲೋ|ಕೆಜಿ)/i,
    // currency before digit + per/kg: "₹20 per kg", "₹20 ಪರ್ ಕೆಜಿ", "Rs 20/kg"
    /(?:rs\.?|₹|रुपये|ರೂಪಾಯಿ)\s*(\d+(?:\.\d+)?)\s*(?:per|for|prati|par|प्रति|ಪ್ರತಿ|ಪರ್|\/)\s*(?:kg|kilo|kilogram|किलो|ಕಿಲೋ|ಕೆಜಿ)/i,
    // per/kg before price (rate after unit): "per kg 20", "prati kilo 32"
    /(?:per|prati|par|प्रति|ಪ್ರತಿ|ಪರ್)\s*(?:kg|kilo|kilogram|किलो|ಕಿಲೋ|ಕೆಜಿ)[^\d]{0,12}(\d+(?:\.\d+)?)/i,
    // digit per unit no currency: "20/kg", "20 per kg"
    /(\d+(?:\.\d+)?)\s*(?:per|\/)\s*(?:kg|kilo|kilogram|किलो|ಕಿಲೋ|ಕೆಜಿ)/i,
    // price label then digit: "@20", "rate 20", "bele 32", "ದರ 25"
    /(?:price|rate|belei?|bhav|(?<![a-z])dar|(?<![a-z])at|@|भाव|दर|ಬೆಲೆ|ದರ)[^\d]{0,8}?(\d+(?:\.\d+)?)/i,
    // digit then currency, no unit: "20 rupees", "20rs"
    /(\d+(?:\.\d+)?)\s*(?:rs\.?|rupees?|rupaye|rupayi|रुपये|ರೂಪಾಯಿ)/i,
    // currency then digit, no unit: "₹20"
    /₹\s*(\d+(?:\.\d+)?)/,
  ]
  for (const pattern of patterns) {
    const m = text.match(pattern)
    if (m) return Number(m[1])
  }
  // Spoken word amounts: "thirty rupees", "bele iruvattu aidu", "at forty paanch"
  const tokens = allTokens(text)
  for (let i = 0; i < tokens.length; i++) {
    // Handle "₹" as a standalone token (after allTokens splits it)
    if (tokens[i] === '₹') {
      const after = numberAfter(tokens, i)
      if (after != null) return after
    }
    if (isCurrencyToken(tokens[i])) {
      const before = numberBefore(tokens, i)
      if (before != null) return before
      const after = numberAfter(tokens, i)
      if (after != null) return after
    }
  }
  for (let i = 0; i < tokens.length; i++) {
    if (/^(?:per|prati|par|प्रति|ಪ್ರತಿ|ಪರ್)$/i.test(tokens[i])) {
      const before = numberBefore(tokens, i)
      if (before != null) return before
    }
  }
  for (let i = 0; i < tokens.length; i++) {
    if (/^(?:price|rate|bele|belei|bhav|dar|भाव|दर|ಬೆಲೆ|ದರ)$/i.test(tokens[i]) || tokens[i].startsWith('ಬೆಲೆ')) {
      const after = numberAfter(tokens, i)
      if (after != null) return after
    }
  }
  return null
}

// Partial listing details from any utterance (used for slot filling too).
export function parseListingDetails(text) {
  const normalized = toLatinDigits(text)
  return {
    crop: findCrop(normalized),
    quantityKg: quantityKg(normalized.toLowerCase()),
    pricePerKg: pricePerKg(normalized.toLowerCase()),
  }
}

// Edit details: additionally accept bare numbers after price/qty labels
// ("tomato price to 30", "onion quantity 100").
export function parseEditDetails(text) {
  const normalized = toLatinDigits(text)
  const lower = normalized.toLowerCase()
  const base = parseListingDetails(normalized)
  // Labels may carry Kannada/Hindi case suffixes ("ಬೆಲೆಯನ್ನು 35", "ಪ್ರಮಾಣವನ್ನು
  // 120") or transliterated forms ("bele 35", "pramana 120"), hence the
  // bounded non-digit gap between label and amount.
  const priceMatch = lower.match(/(?:price|rate|belei?|bhav|dar|भाव|दर|\u0CAC\u0CC6\u0CB2\u0CC6|\u0CA6\u0CB0)[^\d]{0,10}?(\d+(?:\.\d+)?)/)
  const qtyMatch = lower.match(/(?:quantity|qty|stock|pramana|मात्रा|स्टॉक|\u0CAA\u0CCD\u0CB0\u0CAE\u0CA3|\u0CA6\u0CBE\u0CB8\u0CCD\u0CA4\u0CBE\u0CA8\u0CC1)[^\d]{0,10}?(\d+(?:\.\d+)?)/)
  return {
    crop: base.crop,
    pricePerKg: priceMatch ? Number(priceMatch[1]) : base.pricePerKg,
    quantityKg: qtyMatch ? Number(qtyMatch[1]) : base.quantityKg,
  }
}

const VERBS_OPEN = ['open', 'opens', 'opening', 'go to', 'show', 'take me', 'visit',
  // Hindi
  'खोलो', 'खोलिए', 'दिखाओ', 'जाओ', 'खोल', 'दिखाइए', 'चलो', 'ले जाओ',
  // Kannada script — imperative stems cover ತೆರೆ/ತೆರೆಯಿ/ತೆರೆಯಿರಿ inflections
  'ತೆರೆಯಿರಿ', 'ತೆರೆಯಿ', 'ತೆರೆ', 'ತೋರಿಸಿ', 'ತೋರಿಸು', 'ಹೋಗಿ', 'ನೋಡಿ', 'ನೋಡು',
  'ತೋರು', 'ತೋರಿ',
  // Kanglish transliterations
  'tereyiri', 'tere', 'toreesi', 'hogi', 'nodi',
]

// Inventory action phrases in English, Hindi and Kannada (script plus the
// Latin transliterations Kanglish/Hinglish speakers produce). Entries are
// representative spellings; hasAny folds accent variants onto them.
const ADD_PHRASES = [
  'list', 'sell', 'selling', 'add listing', 'create listing', 'add inventory',
  'add stock', 'add product', 'new inventory', 'new stock', 'put up', 'put on', 'upload',
  'stock up', 'want to sell', 'enlist', 'register', 'insert', 'include',
  'बेचो', 'बेचना', 'बेच', 'list karo', 'लिस्ट करो',
  // Stems, not just imperatives: जोड़ना / जोड़ दीजिए, डाल दीजिए, शामिल कर दीजिए…
  'जोड़', 'शामिल कर', 'डाल', 'दर्ज कर',
  // Stems cover ಮಾಡು/ಮಾಡಿ/ಮಾಡಬೇಕು/ಮಾಡಲು/ಮಾಡುತ್ತೇನೆ inflections alike.
  'ಮಾರಾಟ ಮಾಡ', 'ಮಾರಾಟಮಾಡ', 'ಪಟ್ಟಿ ಮಾಡ', 'ಪಟ್ಟಿಮಾಡ',
  'ಸೇರಿಸ', 'ಸೇರ್ಚಿ', 'ಸೇರ್ಸಿ', 'ಹಾಕ', 'ದಾಖಲಿಸ', 'ವಿಕ್ರಯ', 'ಸೇರ್ಪಡೆ', 'ಬಿತ್ತರಿಸು',
  'serisi', 'haaki', 'maaraata maadi', 'maarata maadi', 'patti maadi', 'becho', 'bechna', 'bechdo',
  'jodo', 'shamil karo', 'daalo', 'darj karo',
]
const ADD_BARE_VERBS = [
  'add', 'adds', 'added', 'adding', 'new', 'जोड़ो', 'शामिल करो', 'ಸೇರಿಸಿ',
  'serisi', 'haaki', 'jodo',
]
const REMOVE_STRONG_PHRASES = [
  'delete', 'deleting', 'remove', 'removing', 'erase', 'delist', 'unlist', 'discard',
  'withdraw', 'get rid of',
  'हटा', 'मिटा', 'निकाल',
  'ಅಳಿಸ', 'ತೆಗೆದುಹಾಕ', 'ತೆಗೆದು ಹಾಕ', 'ತೆಗೆದುಬಿಡ', 'ತೆಗೆಯಿರಿ',
  'hatao', 'hata do', 'mitao', 'nikalo', 'nikal do',
  'alisi', 'alisiri', 'thegedu haaki', 'thegeduhaaki', 'thegeyiri', 'thegedubidi',
]
const REMOVE_WEAK_PHRASES = [
  'clear', 'drop', 'take out', 'take off', 'throw out', 'offline',
  'ಕಿತ್ತುಹಾಕಿ', 'ತೆಗೆದು ಹಾಕು',
]
const UPDATE_PHRASES = [
  'edit', 'editing', 'update', 'updating', 'change', 'changing', 'modify', 'revise',
  'amend', 'fix', 'correct', 'adjust', 'replace', 'increase', 'decrease', 'raise', 'lower', 'set',
  // Stems cover बदलो/बदलिए/बदलना/बदल दीजिए and Kannada inflections alike.
  'बदल', 'अपडेट कर', 'संपादित कर', 'ठीक कर', 'सुधार', 'बढ़ा', 'घटा',
  'ಬದಲಾಯಿಸ', 'ಬದಲಿಸ', 'ಬದಲಾವಣೆ ಮಾಡ', 'ಮಾರ್ಪಡಿಸ', 'ಮಾರ್ಪಾಟು ಮಾಡ', 'ತಿದ್ದುಪಡಿಸ', 'ತಿದ್ದುಪಡಿ ಮಾಡ', 'ಸರಿಪಡಿಸ', 'ಹೆಚ್ಚಿಸ', 'ಕಡಿಮೆ ಮಾಡ',
  'badlo', 'badal do', 'update karo', 'theek karo', 'sudharo', 'badhao', 'ghatao', 'badalisi',
  'badalayisi', 'maarpaatu maadi', 'maarpatu maadi', 'thiddupadi maadi', 'saripadisi', 'hecchisi', 'kadime maadi',
]
const QUESTION_WORDS = [
  'what', 'how', 'kya', 'kitna', 'eshtu', 'best',
  'ಎಷ್ಟು', 'ಏನು', 'कितना', 'क्या',
]

function nav(route, area) {
  return { type: 'navigate', route, area }
}

function parseNavigation(text, role) {
  const isFarmer = role === 'farmer'
  const isBuyer = role === 'buyer'
  const isAdmin = role === 'admin'

  // Admin desks (admins only; others get a spoken refusal from the executor)
  const adminAreas = [
    ['verification', ['verification', 'verify users', 'kyc', 'सत्यापन', 'ಪರಿಶೀಲನೆ'], '/admin/verification'],
    ['escrow', ['escrow', 'एस्क्रो', 'ಎಸ್ಕ್ರೋ'], '/admin/escrow'],
    ['disputes', ['dispute', 'विवाद', 'ವಿವಾದ'], '/admin/disputes'],
    ['fraud', ['fraud', 'धोखाधड़ी', 'ವಂಚನೆ'], '/admin/fraud'],
    ['analytics', ['analytics', 'एनालिटिक्स', 'ವಿಶ್ಲೇಷಣೆ'], '/admin/analytics'],
    ['metrics', ['metrics', 'मेट्रिक्स', 'ಮೆಟ್ರಿಕ್'], '/admin/metrics'],
  ]
  for (const [area, words, route] of adminAreas) {
    // Questions like "how does escrow work" are chat, not navigation:
    // admin desks open only on an explicit open/show command.
    if (has(text, words) && (has(text, VERBS_OPEN) || has(text, ['manager', 'queue', 'desk', 'page']))) {
      return isAdmin ? nav(route, area) : { type: 'forbidden', area }
    }
  }
  if (isAdmin && has(text, ['admin', 'एडमिन', 'ಅಡ್ಮಿನ್'])) return nav('/admin', 'dashboard')

  if (has(text, ['notification', 'सूचना', 'ಅಧಿಸೂಚನೆ', 'ನೋಟಿಫಿಕೇಶನ್', 'ಸೂಚನೆ'])) return nav('/notifications', 'notifications')
  if (has(text, ['wallet', 'payout', 'payment', 'वॉलेट', 'पैसे निकाल', 'ಪಾವತಿ', 'ವಾಲೆಟ್', 'ಹಣ ತೆಗೆ'])) {
    return isFarmer ? nav('/farmer/wallet', 'wallet') : nav(isBuyer ? '/buyer/orders' : '/admin', 'wallet')
  }
  if (has(text, ['crop doctor', 'crop disease', 'फसल रोग', 'ಬೆಳೆ ರೋಗ', 'ಕ್ರಾಪ್ ಡಾಕ್ಟರ್', 'ಬೆಳೆ ವೈದ್ಯ', 'फसल डॉक्टर'])) {
    return isFarmer ? nav('/farmer/crop-doctor', 'cropDoctor') : nav('/admin', 'dashboard')
  }
  if (has(text, ['transport', 'ट्रांसपोर्ट', '\u0C8E\u0CBE\u0CB0\u0CBF\u0C97\u0CC6', 'track delivery', 'delivery tracking', 'live tracking', 'track my delivery', 'डिलीवरी ट्रैक', 'डिलीवरी कहाँ', 'ट्रैकिंग', 'ಡೆಲ್ಲಿವರಿ ಟ್ರ್ಯಾಕಿಂಗ್', 'ಲೈವ್ ಟ್ರ್ಯಾಕಿಂಗ್', 'ವಿತರಣೆ', 'ಟ್ರ್ಯಾಕಿಂಗ್', 'ಡೆಲಿವರಿ ಟ್ರ್ಯಾಕ್'])) {
    if (isFarmer) return nav('/farmer/track-delivery', 'trackDelivery')
    if (isBuyer) return nav('/buyer/track-delivery', 'trackDelivery')
    return nav('/admin', 'dashboard')
  }
  if (has(text, ['booking', 'बुकिंग', 'ಬುಕಿಂಗ್', 'ಮುಂಗಡ', 'अग्रिम बुकिंग', 'ಮುಂಗಡ ಬುಕಿಂಗ್'])) {
    if (isFarmer) return nav('/farmer/bookings', 'bookings')
    if (isBuyer) return nav('/buyer/bookings', 'bookings')
    return nav('/admin', 'dashboard')
  }
  if (has(text, ['profile', 'प्रोफ़ाइल', 'प्रोफाइल', 'ಮಾದರಿ', 'ಪ್ರೊಫೈಲ್', 'खाता सेटिंग', 'ಖಾತೆ ಸೆಟ್ಟಿಂಗ್'])) {
    if (isFarmer) return nav('/farmer/profile', 'profile')
    if (isBuyer) return nav('/buyer/profile', 'profile')
    return nav('/admin', 'dashboard')
  }
  if (has(text, ['inventory', 'my listings', 'my listing', 'मेरी लिस्टिंग', 'इन्वेंटरी', 'इन्वेन्टरी', 'सूची', 'ದಾಸ್ತಾನು', 'ಇನ್ವೆಂಟರಿ', 'ಇನ್ವೆಂಟ್ರಿ', 'ಪಟ್ಟಿ ತೆರೆ', 'ನನ್ನ ಪಟ್ಟಿ'])) {
    return isFarmer ? nav('/farmer/inventory', 'inventory') : nav('/buyer/market', 'market')
  }
  if (has(text, ['cart', 'टोकरी', 'कार्ट', 'ಕಾರ್ಟ್', 'ಖರೀದಿ ಕಾರ್ಟ್'])) {
    return isBuyer ? nav('/buyer/cart', 'cart') : nav('/buyer/cart', 'cart')
  }
  if (has(text, ['order', 'ऑर्डर', 'आर्डर', 'ಆರ್ಡರ್', 'ನನ್ನ ಆರ್ಡರ್', 'मेरे ऑर्डर', 'ಆರ್ಡರ್ ಇತಿಹಾಸ'])) {
    if (isFarmer) return nav('/farmer/orders', 'orders')
    if (isBuyer) return nav('/buyer/orders', 'orders')
    return nav('/admin/escrow', 'orders')
  }
  if (has(text, ['create listing', 'new listing', 'add listing', 'लिस्टिंग बनाओ', 'लिस्टिंग जोड़ो', 'ಹೊಸ ಪಟ್ಟಿ', 'ಹೊಸ ಲಿಸ್ಟಿಂಗ್'])) {
    return isFarmer ? nav('/farmer/create-listing', 'createListing') : { type: 'forbidden', area: 'createListing' }
  }
  if (has(text, ['voice', 'kisanvani', 'kisan vani', 'आवाज़', 'आवाज', 'ಧ್ವನಿ', 'ಕಿಸಾನ್ ವಾಣಿ']) && has(text, ['open', 'go', 'खोल', 'ತೆರೆ', 'ಹೋಗಿ'])) {
    return isFarmer ? nav('/farmer/kisan-vani', 'voice') : nav('/farmer/kisan-vani', 'voice')
  }
  if (has(text, ['market', 'catalog', 'बाज़ार', 'बाजार', 'ಮಾರುಕಟ್ಟೆ', 'ಕ್ಯಾಟಲಾಗ್', 'मंडी कैटलॉग'])) {
    return isBuyer ? nav('/buyer/market', 'market') : nav('/buyer/market', 'market')
  }
  if (has(text, ['dashboard', 'home', 'डैशबोर्ड', 'होम', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್', 'ಮುಖ್ಯ ಪುಟ', 'ಹೋಮ್', 'मुख्य पेज'])) {
    if (isFarmer) return nav('/farmer/dashboard', 'dashboard')
    if (isBuyer) return nav('/buyer/market', 'dashboard')
    return nav('/admin', 'dashboard')
  }
  return null
}

// Returns a structured command or null (caller falls back to chat QA).
export function parseVoiceCommand(rawText, { role = 'farmer' } = {}) {
  const text = toLatinDigits(rawText).toLowerCase().trim()
  if (!text) return null
  const isFarmer = role === 'farmer'
  const isBuyer = role === 'buyer'

  // Language switching: "change language to Hindi", "hindi mein bolo"
  const wantsLanguage = has(text, ['language', 'भाषा', 'ಭಾಷೆ', 'बदल', 'ಬದಲಾಯಿಸಿ', 'speak in', 'बोलो', 'ಹೇಳಿ'])
  if (wantsLanguage) {
    if (hasAny(text, ['hindi', 'हिन्दी', 'हिंदी', 'हिन्द'])) return { type: 'set_language', language: 'hi' }
    if (hasAny(text, ['kannada', 'ಕನ್ನಡ'])) return { type: 'set_language', language: 'kn' }
    if (hasAny(text, ['english', 'अंग्रेज़ी', 'अंग्रेजी', 'ಇಂಗ್ಲಿಷ್'])) return { type: 'set_language', language: 'en' }
  }

  if (has(text, ['what can you do', 'help me', 'मदद करो', 'मेरी मदद', 'सहायता', 'ಏನು ಮಾಡಬಲ್ಲಿರಿ', 'ಸಹಾಯ ಮಾಡಿ', 'what do you do'])) {
    return { type: 'help' }
  }

  const details = parseListingDetails(text)
  const inventoryWord = hasAny(text, [
    'inventory', 'stock', 'listing', 'listings',
    'इन्वेंटरी', 'स्टॉक', 'लिस्टिंग',
    '\u0CA6\u0CBE\u0CB8\u0CCD\u0CA4\u0CBE\u0CA8\u0CC1', 'ಸ್ಟಾಕ್', 'ಪಟ್ಟಿ', 'ಇನ್ವೆಂಟರಿ', 'ಇನ್ವೆಂಟ್ರಿ',
  ])
  const cartVerb = hasAny(text, [
    'add to cart', 'add cart', 'cart mein', 'cart me', 'cart ge serisi', 'cart li haaki',
    'टोकरी में', 'कार्ट में', 'ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಿ', 'ಕಾರ್ಟ್ ಸೇರಿಸಿ', 'ಕಾರ್ಟ್ ಹಾಕಿ', 'ಕಾರ್ಟ್‌ಗೆ ಹಾಕಿ',
  ]) || (/cart/.test(text) && hasAny(text, ['add', 'डालो', '\u0CB8\u0CC7\u0CB0\u0CBF\u0CB8\u0CBF', 'serisi', 'haaki']))
  const questionish = hasAny(text, QUESTION_WORDS)
  // Bare "add"/"new" counts only with an inventory noun (or when no cart is
  // meant); a farmer stating crop+quantity+price needs no verb at all.
  const createVerb = !cartVerb && details.crop && (
    hasAny(text, ADD_PHRASES)
    || (inventoryWord && hasAny(text, ADD_BARE_VERBS))
    || (hasAny(text, ['add', 'adds', 'added', 'adding']) && !hasAny(text, ['to cart', 'in cart']))
    || (hasAny(text, ['for sale']) && (details.quantityKg || details.pricePerKg))
    || (isFarmer && details.quantityKg && details.pricePerKg && !questionish)
  )
  const editVerb = hasAny(text, UPDATE_PHRASES)
  // Strong remove verbs work alone ("delete tomato"); weaker ones
  // ("clear", "take off", "drop") need an inventory/from context so that
  // "drop the tomato price" stays an edit, not a deletion.
  const deleteVerb = details.crop && (
    hasAny(text, REMOVE_STRONG_PHRASES)
    || (hasAny(text, REMOVE_WEAK_PHRASES)
      && (inventoryWord || hasAny(text, ['from', 'my', 'offline', 'mine'])))
  )

  if (deleteVerb && details.crop) {
    return { type: 'delete_listing', crop: details.crop, farmerOnly: !isFarmer }
  }

  const createResult = createVerb && details.crop ? {
    type: 'create_listing',
    crop: details.crop,
    quantityKg: details.quantityKg,
    pricePerKg: details.pricePerKg,
    district: findDistrict(text),
    missing: [
      ...(!details.quantityKg ? ['quantityKg'] : []),
      ...(!details.pricePerKg ? ['pricePerKg'] : []),
    ],
    farmerOnly: !isFarmer,
  } : null

  // A strong add phrase with no price/qty label is a create even if a fuzzy
  // update phrase also matched tokens ("maarata madi" ~ "maarpaatu maadi").
  // Labelled values ("update tomato price…") stay edits, handled below.
  const hasEditLabel = hasAny(text, [
    'price', 'rate', 'bele', 'belei', 'bhav', 'dar', 'quantity', 'qty', 'pramana',
    'भाव', 'दाम', 'दर', 'मात्रा', 'स्टॉक', 'ಬೆಲೆ', 'ದರ', 'ಪ್ರಮಾಣ', 'ದಾಸ್ತಾನು',
  ])
  if (createResult && !hasEditLabel) return createResult

  if (editVerb) {
    const edit = parseEditDetails(text)
    if (edit.crop) {
      return {
        type: 'edit_listing',
        crop: edit.crop,
        quantityKg: edit.quantityKg,
        pricePerKg: edit.pricePerKg,
        missing: [
          ...(!edit.quantityKg && !edit.pricePerKg ? ['quantityKg', 'pricePerKg'] : []),
        ],
        farmerOnly: !isFarmer,
      }
    }
    if (isFarmer) return nav('/farmer/inventory', 'inventory')
  }

  if (createResult) return createResult

  // Implicit edit: a farmer naming a labelled value ("tomato bele 35",
  // "ಈರುಳ್ಳಿ ಪ್ರಮಾಣ 120") means "set this on my listing" even without a
  // verb. Full crop+quantity+price statements were already handled above
  // as creates, and questions ("tomato bele eshtu?") stay price lookups.
  if (isFarmer && details.crop && !questionish) {
    const edit = parseEditDetails(text)
    const hasPriceLabel = hasAny(text, ['price', 'rate', 'bele', 'belei', 'bhav', 'dar', 'भाव', 'दर', 'ಬೆಲೆ', 'ದರ'])
    const hasQtyLabel = hasAny(text, ['quantity', 'qty', 'pramana', 'मात्रा', 'स्टॉक', 'ಪ್ರಮಾಣ', 'ದಾಸ್ತಾನು'])
    if ((hasPriceLabel && edit.pricePerKg) || (hasQtyLabel && edit.quantityKg)) {
      return {
        type: 'edit_listing',
        crop: edit.crop,
        quantityKg: edit.quantityKg,
        pricePerKg: edit.pricePerKg,
        missing: [
          ...(!edit.quantityKg && !edit.pricePerKg ? ['quantityKg', 'pricePerKg'] : []),
        ],
        farmerOnly: false,
      }
    }
  }

  if (cartVerb && details.crop) {
    return {
      type: 'add_to_cart',
      crop: details.crop,
      quantityKg: details.quantityKg || 50,
      buyerOnly: !isBuyer,
    }
  }

  if (hasAny(text, ['price', 'rate', 'cost', 'bele', 'bhav', 'भाव', 'दाम', 'दर', 'ಬೆಲೆ', 'ದರ']) && details.crop && !createVerb) {
    return { type: 'market_price', crop: details.crop, district: findDistrict(text) }
  }

  if (hasAny(text, ['search', 'find', 'look for', 'show', 'खोजो', 'ढूंढो', 'dhoondo', 'दिखाओ', 'ಹುಡುಕಿ', 'ತೋರಿಸಿ']) && details.crop) {
    return { type: 'search_market', crop: details.crop, query: details.crop }
  }

  // Read-back summaries ("how many listings do I have?", "KYC status?")
  if (has(text, ['kyc status', 'verification status', 'my verification', 'सत्यापन स्थिति', 'मेरा सत्यापन', 'ನನ್ನ ಪರಿಶೀಲನೆ', 'ಪರಿಶೀಲನೆ ಸ್ಥಿತಿ'])) {
    return { type: 'read_summary', topic: 'kyc' }
  }
  if (has(text, ['wallet balance', 'escrow balance', 'how much did i earn', 'my earnings', 'मेरा बैलेंस', 'मेरी कमाई', 'ನನ್ನ ಬ್ಯಾಲೆನ್ಸ್', 'ನನ್ನ ಗಳಿಕೆ'])) {
    return { type: 'read_summary', topic: 'wallet' }
  }
  if (has(text, ['how many orders', 'order count', 'pending orders', 'कितने ऑर्डर', 'कितने आदेश', 'ಎಷ್ಟು ಆರ್ಡರ್', 'ಎಷ್ಟು ಆದೇಶ'])) {
    return { type: 'read_summary', topic: 'orders' }
  }
  if (has(text, ['how many listings', 'inventory count', 'how much stock', 'मेरी लिस्टिंग कितनी', 'कितनी लिस्टिंग', 'ಎಷ್ಟು ಪಟ್ಟಿಗಳು', 'ದಾಸ್ತಾನು ಎಷ್ಟು'])) {
    return { type: 'read_summary', topic: 'inventory' }
  }

  const navigation = parseNavigation(text, role)
  if (navigation) {
    if (has(text, VERBS_OPEN) || navigation.type === 'forbidden' || ['orders', 'profile', 'notifications', 'cart', 'inventory', 'market', 'dashboard', 'wallet', 'bookings', 'trackDelivery', 'cropDoctor'].includes(navigation.area)) {
      return navigation
    }
  }

  return null
}
