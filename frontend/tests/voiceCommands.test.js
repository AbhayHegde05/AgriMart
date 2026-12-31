// Voice agent command parser: spoken commands -> structured app actions.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseVoiceCommand, parseListingDetails } from '../src/lib/voiceCommands.js'

test('parses a full voice listing command', () => {
  const cmd = parseVoiceCommand('list 30kg of tomato, 25rs per kg', { role: 'farmer' })
  assert.equal(cmd.type, 'create_listing')
  assert.equal(cmd.crop, 'Tomato')
  assert.equal(cmd.quantityKg, 30)
  assert.equal(cmd.pricePerKg, 25)
  assert.deepEqual(cmd.missing, [])
})

test('parses quintals and Hindi crop/price words', () => {
  const details = parseListingDetails('5 क्विंटल प्याज़, 30 रुपये प्रति किलो')
  assert.equal(details.crop, 'Onion')
  assert.equal(details.quantityKg, 500)
  assert.equal(details.pricePerKg, 30)
})

test('parses Kannada digits speech', () => {
  const cmd = parseVoiceCommand('ನನ್ನ ಬಳಿ 200 ಕಿಲೋ ಟೊಮ್ಯಾಟೊ 28 ರೂಪಾಯಿ ಬೆಂಗಳೂರಿನಲ್ಲಿ ಇದೆ, ಮಾರಾಟ ಮಾಡು', { role: 'farmer' })
  assert.equal(cmd.type, 'create_listing')
  assert.equal(cmd.crop, 'Tomato')
  assert.equal(cmd.quantityKg, 200)
})

test('incomplete listing reports missing slots for follow-up', () => {
  const cmd = parseVoiceCommand('sell tomato', { role: 'farmer' })
  assert.equal(cmd.type, 'create_listing')
  assert.deepEqual(cmd.missing, ['quantityKg', 'pricePerKg'])
})

test('buyer add to cart with quantity', () => {
  const cmd = parseVoiceCommand('add 10kg tomato to cart', { role: 'buyer' })
  assert.deepEqual(
    { type: cmd.type, crop: cmd.crop, quantityKg: cmd.quantityKg, buyerOnly: cmd.buyerOnly },
    { type: 'add_to_cart', crop: 'Tomato', quantityKg: 10, buyerOnly: false }
  )
})

test('market price lookup with district', () => {
  const cmd = parseVoiceCommand('what is the market price of Tomato in Kolar', { role: 'buyer' })
  assert.equal(cmd.type, 'market_price')
  assert.equal(cmd.crop, 'Tomato')
  assert.equal(cmd.district, 'Kolar')
})

test('navigation respects role', () => {
  assert.equal(parseVoiceCommand('open my orders', { role: 'farmer' }).route, '/farmer/orders')
  assert.equal(parseVoiceCommand('show my orders', { role: 'buyer' }).route, '/buyer/orders')
  assert.equal(parseVoiceCommand('open profile', { role: 'buyer' }).route, '/buyer/profile')
  assert.equal(parseVoiceCommand('go to notifications', { role: 'admin' }).route, '/notifications')
})

test('admin areas are forbidden for non-admins', () => {
  assert.deepEqual(parseVoiceCommand('open verification', { role: 'farmer' }), { type: 'forbidden', area: 'verification' })
  assert.equal(parseVoiceCommand('open escrow manager', { role: 'admin' }).route, '/admin/escrow')
})

test('language switch intents', () => {
  assert.deepEqual(parseVoiceCommand('change language to Hindi', { role: 'buyer' }), { type: 'set_language', language: 'hi' })
  assert.deepEqual(parseVoiceCommand('speak in Kannada', { role: 'farmer' }), { type: 'set_language', language: 'kn' })
})

test('search market intent carries the crop', () => {
  const cmd = parseVoiceCommand('search onion in market', { role: 'buyer' })
  assert.equal(cmd.type, 'search_market')
  assert.equal(cmd.crop, 'Onion')
})

test('add inventory is a create listing command', () => {
  const cmd = parseVoiceCommand('add inventory 40kg onion at 32 rupees per kg', { role: 'farmer' })
  assert.equal(cmd.type, 'create_listing')
  assert.equal(cmd.crop, 'Onion')
  assert.equal(cmd.quantityKg, 40)
  assert.equal(cmd.pricePerKg, 32)
})

test('edit inventory price and quantity', () => {
  const price = parseVoiceCommand('edit tomato price to 30', { role: 'farmer' })
  assert.equal(price.type, 'edit_listing')
  assert.equal(price.crop, 'Tomato')
  assert.equal(price.pricePerKg, 30)

  const qty = parseVoiceCommand('update onion quantity to 100 kg', { role: 'farmer' })
  assert.equal(qty.type, 'edit_listing')
  assert.equal(qty.crop, 'Onion')
  assert.equal(qty.quantityKg, 100)

  const incomplete = parseVoiceCommand('edit tomato listing', { role: 'farmer' })
  assert.equal(incomplete.type, 'edit_listing')
  assert.deepEqual(incomplete.missing, ['quantityKg', 'pricePerKg'])
})

test('delete inventory command', () => {
  const cmd = parseVoiceCommand('delete my onion listing', { role: 'farmer' })
  assert.equal(cmd.type, 'delete_listing')
  assert.equal(cmd.crop, 'Onion')
})

test('read-back summary intents', () => {
  assert.deepEqual(parseVoiceCommand('how many listings do I have?', { role: 'farmer' }), { type: 'read_summary', topic: 'inventory' })
  assert.equal(parseVoiceCommand('how many orders are pending?', { role: 'buyer' }).topic, 'orders')
  assert.equal(parseVoiceCommand('what is my wallet balance?', { role: 'farmer' }).topic, 'wallet')
  assert.equal(parseVoiceCommand('what is my KYC status?', { role: 'farmer' }).topic, 'kyc')
  // Plain navigation still wins for "open my orders"
  assert.equal(parseVoiceCommand('open my orders', { role: 'buyer' }).type, 'navigate')
})

test('unrelated chat falls through to the assistant', () => {
  assert.equal(parseVoiceCommand('how does escrow work', { role: 'buyer' }), null)
  assert.equal(parseVoiceCommand('thank you very much', { role: 'farmer' }), null)
})
