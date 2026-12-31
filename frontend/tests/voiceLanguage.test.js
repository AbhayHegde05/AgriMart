import test from 'node:test'
import { playSpeech } from '../src/lib/speechPlayback.js'
import assert from 'node:assert/strict'
import { preferredVoice, recognitionText, parseListingOfflineFallback } from '../src/lib/voiceLanguage.js'

test('Kannada uses backend audio first and falls back to a native voice', async () => {
  let item, done
  globalThis.window = { speechSynthesis: {
    getVoices: () => [{ lang: 'kn_IN' }], speak: value => { item = value },
  } }
  globalThis.SpeechSynthesisUtterance = class {}
  globalThis.Audio = class {
    play() { return Promise.resolve() }
    pause() {}
  }
  const stop = playSpeech({
    text: 'ನಮಸ್ಕಾರ', lang: 'kn', onDone: failed => { done = failed },
    loadAudio: async () => { throw new Error('backend down') },
  })
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(item.lang, 'kn-IN')
  item.onend()
  assert.equal(done, false)
  stop()
})

test('missing Kannada voice requests online audio and stop cancels pending playback', async () => {
  globalThis.window = { speechSynthesis: { getVoices: () => [{ lang: 'en-IN' }] } }
  let signal, spoken, completed = false
  const stop = playSpeech({
    text: 'ಬೆಲೆ ₹25', lang: 'kn', onDone: () => { completed = true },
    loadAudio: async (text, requestSignal) => {
      spoken = text
      signal = requestSignal
      return new Blob(['audio'])
    },
  })
  stop()
  await Promise.resolve()
  assert.match(spoken, /ರೂಪಾಯಿ/)
  assert.equal(signal.aborted, true)
  assert.equal(completed, false)
})

test('prefer natural Indian voices and avoid unrelated languages', () => {
  const voices = ['en-US', 'hi-IN', 'kn_IN', 'en-IN', 'en-IN'].map((lang, i) => ({
    lang, name: i === 4 ? 'Natural' : 'Default',
  }))
  assert.equal(preferredVoice(voices, 'en'), voices[4])
  assert.equal(preferredVoice(voices, 'hi'), voices[1])
  assert.equal(preferredVoice(voices, 'kn'), voices[2])
  assert.equal(preferredVoice(voices.slice(0, 2), 'kn'), undefined)
})

test('retain pauses between results and wait for the corrected final phrase', () => {
  const first = { 0: { transcript: ' 30 kg tomato' }, isFinal: true }
  const last = { 0: { transcript: 'at 20' }, isFinal: false }
  assert.deepEqual(recognitionText([first, last]), { text: '30 kg tomato at 20', final: false })
  last[0].transcript = 'at 25'
  last.isFinal = true
  assert.deepEqual(recognitionText([first, last]), { text: '30 kg tomato at 25', final: true })
})

test('native digits, Indian units and common crop variants', () => {
  for (const [text, crop, weight, price] of [
    ['೩೦ ಕಿಲೋ ಟೊಮ್ಯಾಟೊ ೨೫ ರೂಪಾಯಿ', 'Tomato', 30, 25],
    ['५ क्विंटल प्याज़ ३० रुपये', 'Onion', 500, 30],
    ['1,200 kg tomatoes at ₹28', 'Tomato', 1200, 28],
    ['5 quintal pyaaz, 30 rs/kg', 'Onion', 500, 30],
  ]) {
    assert.deepEqual(parseListingOfflineFallback(text, 'Mysore'), {
      crop_type: crop, quantity_kg: weight, price_per_kg: price, district: 'Mysore',
    })
  }
})

test('offline fallback understands accented and transliterated listings', () => {
  for (const [text, crop, weight, price] of [
    ['eerulli serisi 50 kilo, bele 32 rupayi', 'Onion', 50, 32],
    ['add inventary 40 kilo tomatto, thirty rupees per kilo', 'Tomato', 40, 30],
    ['ondu quintal tomato serisi, bele iruvattu aidu rupayi', 'Tomato', 100, 25],
  ]) {
    assert.deepEqual(parseListingOfflineFallback(text, 'Mysore'), {
      crop_type: crop, quantity_kg: weight, price_per_kg: price, district: 'Mysore',
    })
  }
})

test('incomplete speech does not become an invented listing', () => {
  for (const text of ['tomato', '₹30 tomato', '30 kg at ₹25', '30 kg tomato', 'टमाटर ५ किलो']) {
    assert.equal(parseListingOfflineFallback(text), null)
  }
})
