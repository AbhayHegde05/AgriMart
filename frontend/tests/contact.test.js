import test from 'node:test'
import assert from 'node:assert/strict'
import { messageFor, phoneLink } from '../src/lib/contact.js'
import { matchingVoices } from '../src/lib/voiceLanguage.js'

const buyer = '11111111-1111-4111-8111-111111111111'
const listing = '22222222-2222-4222-8222-222222222222'

test('demo records and empty messages cannot create a chat', () => {
  assert.equal(messageFor('cat-1', buyer, 'hello'), null)
  assert.equal(messageFor(listing, 'demo', 'hello'), null)
  assert.equal(messageFor(listing, buyer, '  '), null)
  assert.equal(messageFor(listing, buyer, 'x'.repeat(1501)), null)
})

test('the server determines sender and farmer, never the message composer', () => {
  assert.deepEqual(messageFor(listing, buyer, '  ನಮಸ್ಕಾರ  '), {
    buyer_id: buyer, listing_id: listing, body: 'ನಮಸ್ಕಾರ',
  })
})

test('dial links require a plain phone number and exclude extensions and service codes', () => {
  assert.equal(phoneLink('90000 00000'), 'tel:+919000000000')
  assert.equal(phoneLink('+91-90000-00000'), 'tel:+919000000000')
  for (const value of [null, 'cat-1', 'tel:9000000000', '+919000000000;123', '*123#']) {
    assert.equal(phoneLink(value), null)
  }
})

test('accent choices include only voices for the selected language', () => {
  const voices = ['en-US', 'hi-IN', 'kn_IN', 'en-IN'].map(lang => ({ lang }))
  assert.deepEqual(matchingVoices(voices, 'kn'), [voices[2]])
  assert.deepEqual(matchingVoices(voices, 'en'), [voices[0], voices[3]])
})
