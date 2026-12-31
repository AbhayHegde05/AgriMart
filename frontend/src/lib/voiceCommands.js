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
  return String(text || '').replace(/[०-९೦-೯]/g, (d) => DIGIT_MAP[d])
}

const CROPS = [
  ['Tomato', ['tomato', 'टमाटर', 'ಟೊಮ್ಯಾಟೊ', 'ಟೊಮಾಟೊ']],
  ['Onion', ['onion', 'प्याज़', 'प्याज', 'ईರುಳ್ಳಿ']],
  ['Potato', ['potato', 'आलू', 'ಆಲೂಗಡ್ಡೆ']],
  ['Wheat', ['wheat', 'गेहूं', 'गेहूँ', 'ಗೋಧಿ']],
  ['Rice', ['rice', 'चावल', 'धान', 'ಭತ್ತ', 'ಅಕ್ಕಿ']],
  ['Maize', ['maize', 'corn', 'मक्का', 'ಜೋಳ', 'ಮೆಕ್ಕೆಜೋಳ']],
  ['Chilli', ['chilli', 'chilly', 'chili', 'मिर्च', 'ಕೆಂಪುಮೆಣಸು', 'ಮೆಣಸಿನಕಾಯಿ']],
  ['Mango', ['mango', 'आम', 'ಮಾವಿನಹಣ್ಣು', 'ಮಾವು']],
  ['Banana', ['banana', 'केला', 'ಬಾಳೆಹಣ್ಣು']],
  ['Groundnut', ['groundnut', 'peanut', 'मूंगफली', 'ಕಡಲೆಕಾಯಿ']],
  ['Cotton', ['cotton', 'कपास', 'ಹತ್ತಿ']],
  ['Soybean', ['soybean', 'सोयाबीन', 'ಸೋಯಾಬೀನ್']],
  ['Sugarcane', ['sugarcane', 'sugar cane', 'गन्ना', 'ईख', 'ಕಬ್ಬು']],
  ['Turmeric', ['turmeric', 'हल्दी', 'ಅರಿಶಿನ']],
  ['Ginger', ['ginger', 'अदरक', 'ಶುಂಠಿ']],
]

export function findCrop(text) {
  const lower = ` ${toLatinDigits(text).toLowerCase()} `
  for (const [canonical, aliases] of CROPS) {
    if (aliases.some((alias) => lower.includes(alias))) return canonical
  }
  return null
}

const DISTRICTS = [
  'Bangalore Urban', 'Bangalore Rural', 'Bengaluru', 'Mysore', 'Mysuru', 'Kolar', 'Tumkur',
  'Mandya', 'Hassan', 'Hubli', 'Dharwad', 'Belgaum', 'Raichur', 'Bellary', 'Nashik',
  'Pune', 'Mumbai', 'Nagpur', 'Indore', 'Bhopal', 'Jaipur', 'Delhi', 'Surat', 'Ahmedabad',
  'Ludhiana', 'Amritsar', 'Lucknow', 'Kanpur', 'Patna', 'Hyderabad', 'Chennai', 'Kochi',
]

export function findDistrict(text) {
  const lower = toLatinDigits(text).toLowerCase()
  return DISTRICTS.find((d) => lower.includes(d.toLowerCase())) || null
}

const NUMBER_WORDS = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
}

function wordNumberBefore(text, unitPattern) {
  const tokens = text.split(/[^a-z]+/).filter(Boolean)
  const unitIdx = tokens.findIndex((tok) => unitPattern.test(tok))
  if (unitIdx < 1) return null
  // walk backwards over number words (e.g. "thirty five kg", "five hundred kg" simplified)
  let value = 0
  let used = false
  for (let i = unitIdx - 1; i >= 0; i--) {
    const tok = tokens[i]
    if (tok === 'hundred') { value = (value || 1) * 100; used = true; continue }
    if (tok === 'thousand') { value = (value || 1) * 1000; used = true; continue }
    if (Object.hasOwn(NUMBER_WORDS, tok)) { value += NUMBER_WORDS[tok]; used = true; continue }
    break
  }
  return used ? value : null
}

function quantityKg(text) {
  // No trailing \b: JS word boundaries do not fire after Devanagari/Kannada letters.
  const digit = text.match(/(\d+(?:\.\d+)?)\s*(kg|kgs|kilograms?|kilo|किलो|ಕಿಲೋ|quintals?|क्विंटल|ಕ್ವಿಂಟಾಲ್|tonnes?|tons?|टन|ಟನ್)/)
  if (digit) {
    const n = Number(digit[1])
    const unit = digit[2]
    if (/quintal|क्विंटल|ಕ್ವಿಂಟಾಲ್/.test(unit)) return n * 100
    if (/ton|टन|ಟನ್/.test(unit)) return n * 1000
    return n
  }
  const wordQty = wordNumberBefore(text.toLowerCase(), /^(kg|kgs|kilograms?|kilo|quintals?|tonnes?|tons?)$/)
  if (wordQty == null) return null
  const unitMatch = text.toLowerCase().match(/(quintals?|tonnes?|tons?)/)
  if (unitMatch) return wordQty * (/quintal/.test(unitMatch[1]) ? 100 : 1000)
  return wordQty
}

function pricePerKg(text) {
  const patterns = [
    /(\d+(?:\.\d+)?)\s*(?:rs\.?|rupees?|₹|रुपये|रूपए|ರೂಪಾಯಿ)\s*(?:per|for|prati|प्रति|ಪ್ರತಿ)?\s*(?:kg|kilo|kilogram|किलो|ಕಿಲೋ)/,
    /(?:per|prati|प्रति|ಪ್ರತಿ)\s*(?:kg|kilo|kilogram|किलो|ಕಿಲೋ)[^\d]{0,12}(\d+(?:\.\d+)?)/,
    /(?:price|rate|at|@)\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)/,
    /(\d+(?:\.\d+)?)\s*(?:rs\.?|rupees?|रुपये|ರೂಪಾಯಿ)/,
  ]
  for (const pattern of patterns) {
    const m = text.match(pattern)
    if (m) return Number(m[1])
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
  const priceMatch = lower.match(/(?:price|rate|भाव|दर|बೆಲೆ|ದರ)\s*(?:to|is|=|है)?\s*(?:₹|rs\.?)?\s*(\d+(?:\.\d+)?)/)
  const qtyMatch = lower.match(/(?:quantity|qty|stock|मात्रा|स्टॉक|ಪ್ರಮಾಣ|ದಾಸ್ತಾನು)\s*(?:to|is|=)?\s*(\d+(?:\.\d+)?)/)
  return {
    crop: base.crop,
    pricePerKg: priceMatch ? Number(priceMatch[1]) : base.pricePerKg,
    quantityKg: qtyMatch ? Number(qtyMatch[1]) : base.quantityKg,
  }
}

const has = (text, words) => words.some((w) => text.includes(w))

const VERBS_OPEN = ['open', 'go to', 'show', 'take me', 'visit', 'खोलो', 'खोलिए', 'दिखाओ', 'जाओ', 'खोल', 'ತೆರೆಯಿರಿ', 'ತೋರಿಸಿ', 'ಹೋಗಿ', 'ನೋಡಿ']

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
    ['kiosks', ['kiosk', 'कियोस्क', 'ಕಿಯೋಸ್ಕ್'], '/admin/kiosks'],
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

  if (has(text, ['notification', 'सूचना', 'ಅಧಿಸೂಚನೆ'])) return nav('/notifications', 'notifications')
  if (has(text, ['wallet', 'payout', 'payment', 'वॉलेट', 'पैसे निकाल', 'ಪಾವತಿ'])) {
    return isFarmer ? nav('/farmer/wallet', 'wallet') : nav(isBuyer ? '/buyer/orders' : '/admin', 'wallet')
  }
  if (has(text, ['crop doctor', 'crop disease', 'फसल रोग', 'ಬೆಳೆ ರೋಗ'])) {
    return isFarmer ? nav('/farmer/crop-doctor', 'cropDoctor') : nav('/admin', 'dashboard')
  }
  if (has(text, ['transport', 'ट्रांसपोर्ट', 'सारಿಗೆ', 'track delivery', 'delivery tracking', 'live tracking', 'track my delivery', 'डिलीवरी ट्रैक', 'डिलीवरी कहाँ', 'ट्रैकिंग', 'ಡೆಲ್ಲಿವರಿ ಟ್ರ್ಯಾಕಿಂಗ್', 'ಲೈವ್ ಟ್ರ್ಯಾಕಿಂಗ್', 'ವಿತರಣೆ'])) {
    if (isFarmer) return nav('/farmer/track-delivery', 'trackDelivery')
    if (isBuyer) return nav('/buyer/track-delivery', 'trackDelivery')
    return nav('/admin', 'dashboard')
  }
  if (has(text, ['booking', 'बुकिंग', 'ಬುಕಿಂಗ್'])) {
    if (isFarmer) return nav('/farmer/bookings', 'bookings')
    if (isBuyer) return nav('/buyer/bookings', 'bookings')
    return nav('/admin', 'dashboard')
  }
  if (has(text, ['profile', 'प्रोफ़ाइल', 'प्रोफाइल', 'ಮಾದರಿ', 'ಪ್ರೊಫೈಲ್'])) {
    if (isFarmer) return nav('/farmer/profile', 'profile')
    if (isBuyer) return nav('/buyer/profile', 'profile')
    return nav('/admin', 'dashboard')
  }
  if (has(text, ['inventory', 'my listings', 'my listing', 'मेरी लिस्टिंग', 'सूची', 'ದಾಸ್ತಾನು'])) {
    return isFarmer ? nav('/farmer/inventory', 'inventory') : nav('/farmer/inventory', 'inventory')
  }
  if (has(text, ['cart', 'टोकरी', 'कार्ट', 'ಕಾರ್ಟ್'])) {
    return isBuyer ? nav('/buyer/cart', 'cart') : nav('/buyer/cart', 'cart')
  }
  if (has(text, ['order', 'ऑर्डर', 'आर्डर', 'ಆರ್ಡರ್'])) {
    if (isFarmer) return nav('/farmer/orders', 'orders')
    if (isBuyer) return nav('/buyer/orders', 'orders')
    return nav('/admin/escrow', 'orders')
  }
  if (has(text, ['create listing', 'new listing', 'add listing', 'लिस्टिंग बनाओ', 'लिस्टिंग जोड़ो', 'ಹೊಸ ಪಟ್ಟಿ'])) {
    return isFarmer ? nav('/farmer/create-listing', 'createListing') : { type: 'forbidden', area: 'createListing' }
  }
  if (has(text, ['voice', 'kisanvani', 'kisan vani', 'आवाज़', 'आवाज', 'ಧ್ವನಿ']) && has(text, ['open', 'go', 'खोल', 'ತೆರೆ'])) {
    return isFarmer ? nav('/farmer/kisan-vani', 'voice') : nav('/farmer/kisan-vani', 'voice')
  }
  if (has(text, ['market', 'catalog', 'बाज़ार', 'बाजार', 'ಮಾರುಕಟ್ಟೆ'])) {
    return isBuyer ? nav('/buyer/market', 'market') : nav('/buyer/market', 'market')
  }
  if (has(text, ['dashboard', 'home', 'डैशबोर्ड', 'होम', 'ಡ್ಯಾಶ್‌ಬೋರ್ಡ್'])) {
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
    if (has(text, ['hindi', 'हिन्दी', 'हिंदी', 'हिन्द'])) return { type: 'set_language', language: 'hi' }
    if (has(text, ['kannada', 'ಕನ್ನಡ'])) return { type: 'set_language', language: 'kn' }
    if (has(text, ['english', 'अंग्रेज़ी', 'अंग्रेजी', 'ಇಂಗ್ಲಿಷ್', 'english'])) return { type: 'set_language', language: 'en' }
  }

  if (has(text, ['what can you do', 'help me', 'मदद करो', 'मेरी मदद', 'सहायता', 'ಏನು ಮಾಡಬಲ್ಲಿರಿ', 'ಸಹಾಯ ಮಾಡಿ', 'what do you do'])) {
    return { type: 'help' }
  }

  const details = parseListingDetails(text)
  const inventoryWord = has(text, ['inventory', 'stock', 'इन्वेंटरी', 'स्टॉक', 'दास್ತಾನು', 'ಸ್ಟಾಕ್'])
  const createVerb = has(text, ['list ', 'list(', 'sell', 'add listing', 'create listing', 'add inventory', 'add stock', 'add product', 'new inventory', 'new stock', 'बेचो', 'बेचना', 'बेच', 'list karo', 'लिस्ट करो', 'ಮಾರಾಟ ಮಾಡು', 'ಪಟ್ಟಿ ಮಾಡು', 'ಬಿತ್ತರಿಸು'])
    || (inventoryWord && has(text, ['add', 'new', 'जोड़ो', 'शामिल करो', 'ಸೇರಿಸಿ']))
  const cartVerb = has(text, ['add to cart', 'add cart', 'cart mein', 'cart me', 'टोकरी में', 'कार्ट में', 'ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಿ', 'ಕಾರ್ಟ್ ಸೇರಿಸಿ'])
    || (/cart/.test(text) && has(text, ['add', 'डालो', 'सೇರಿಸಿ']))
  const editVerb = has(text, ['edit', 'update', 'change', 'set ', 'बदलो', 'बदलिए', 'बदल दो', 'अपडेट करो', 'अपडेट कीजिए', 'संपादित करो', 'ಸಂಪಾದಿಸಿ', 'ಬದಲಾಯಿಸಿ', 'ಬದಲಿಸಿ'])
  const deleteVerb = has(text, ['delete', 'remove', 'हटाओ', 'हटा दो', 'मिटाओ', 'ಅಳಿಸಿ', 'ತೆಗೆದುಹಾಕಿ'])
    && has(text, ['listing', 'inventory', 'stock', 'लिस्टिंग', 'इन्वेंटरी', 'स्टॉक', 'ಪಟ್ಟಿ', 'ದಾಸ್ತಾನು'])

  if (deleteVerb && details.crop) {
    return { type: 'delete_listing', crop: details.crop, farmerOnly: !isFarmer }
  }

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

  if (createVerb && details.crop) {
    return {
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

  if (has(text, ['price', 'rate', 'भाव', 'दाम', 'दर', 'ಬೆಲೆ', 'ದರ']) && details.crop && !createVerb) {
    return { type: 'market_price', crop: details.crop, district: findDistrict(text) }
  }

  if (has(text, ['search', 'find', 'खोजो', 'ढूंढो', 'दिखाओ', 'ಹುಡುಕಿ', 'ತೋರಿಸಿ']) && details.crop) {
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
    if (has(text, VERBS_OPEN) || navigation.type === 'forbidden' || ['orders', 'profile', 'notifications', 'cart'].includes(navigation.area)) {
      return navigation
    }
  }

  return null
}
