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

export function parseListingOfflineFallback(text, defaultDistrict = 'Bangalore Urban') {
  text = normalizeSpeech(text)
  const textLower = (text || '').toLowerCase()
  const crops = {
    tomato: 'Tomato', tamatar: 'Tomato', ಟೊಮೇಟೊ: 'Tomato', ಟೊಮ್ಯಾಟೋ: 'Tomato', ಟಮೋಟಾ: 'Tomato', tomatoes: 'Tomato', टमाटर: 'Tomato', ಟೊಮ್ಯಾಟೊ: 'Tomato',
    onion: 'Onion', onions: 'Onion', प्याज: 'Onion', ಈರುಳ್ಳಿ: 'Onion', pyaaz: 'Onion', प्याज़: 'Onion', pyaj: 'Onion',
    potato: 'Potato', potatoes: 'Potato', आलू: 'Potato', ಆಲೂಗಡ್ಡೆ: 'Potato',
    rice: 'Rice', चावल: 'Rice', ಅಕ್ಕಿ: 'Rice',
    wheat: 'Wheat', गेहूं: 'Wheat',
    chilli: 'Chilli', chili: 'Chilli', मिर्च: 'Chilli', ಮೆಣಸಿನಕಾಯಿ: 'Chilli',
    banana: 'Banana', केला: 'Banana', ಬಾಳೆಹಣ್ಣು: 'Banana',
    coconut: 'Coconut', नारियल: 'Coconut', ತೆಂಗಿನಕಾಯಿ: 'Coconut',
    ragi: 'Ragi', ರಾಗಿ: 'Ragi',
    mango: 'Mango', आम: 'Mango', ಮಾವಿನಕಾಯಿ: 'Mango',
  }
  let crop_type = null
  for (const [k, v] of Object.entries(crops)) {
    if (textLower.includes(k)) { crop_type = v; break }
  }

  const quantity = text.match(/(\d+(?:\.\d+)?)\s*(kg|kilo|quintal|qtl|ton|किलो|क्विंटल|टन|ಕಿಲೋ|ಕೆಜಿ|ಕ್ವಿಂಟಲ್|ಟನ್)/i)
  if (!crop_type || !quantity) return null
  const multiplier = /quintal|qtl|क्विंटल|ಕ್ವಿಂಟಲ್/i.test(quantity[2]) ? 100 : /ton|टन|ಟನ್/i.test(quantity[2]) ? 1000 : 1
  const quantity_kg = Number(quantity[1]) * multiplier
  const remaining = text.replace(quantity[0], ' ')
  const price = remaining.match(/(\d+(?:\.\d+)?)\s*(?:rs|₹|rupees?|per|\/|रुप|ರೂ)/i)
    || remaining.match(/(?:\bat|price|rate|@|rs\.?|₹|rupees?|रुपये|ರೂಪಾಯಿ)\s*(\d+(?:\.\d+)?)/i)
  const price_per_kg = Number(price?.[1])
  if (!(quantity_kg > 0 && price_per_kg > 0)) return null

  const districts = {
    bangalore: 'Bangalore Urban', bengaluru: 'Bangalore Urban', बेंगलुरु: 'Bangalore Urban', ಬೆಂಗಳೂರು: 'Bangalore Urban',
    mysore: 'Mysore', mysuru: 'Mysore', मैसूर: 'Mysore', ಮೈಸೂರು: 'Mysore',
    hubli: 'Hubli', हुबली: 'Hubli', ಹುಬ್ಬಳ್ಳಿ: 'Hubli',
    dharwad: 'Dharwad', धारवाड़: 'Dharwad', ಧಾರವಾಡ: 'Dharwad',
    mangalore: 'Mangalore', मैंगलोर: 'Mangalore', ಮಂಗಳೂರು: 'Mangalore',
    belgaum: 'Belgaum', बेलगाम: 'Belgaum', ಬೆಳಗಾವಿ: 'Belgaum',
    kolar: 'Kolar', ಕೋಲಾರ: 'Kolar',
  }
  let district = defaultDistrict
  for (const [k, v] of Object.entries(districts)) {
    if (textLower.includes(k)) { district = v; break }
  }

  return { crop_type, quantity_kg, price_per_kg, district }
}
