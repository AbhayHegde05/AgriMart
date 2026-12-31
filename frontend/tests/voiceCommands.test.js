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

test('Kannada inventory commands parse end-to-end', () => {
  const create = parseVoiceCommand('30 ಕಿಲೋ ಟೊಮ್ಯಾಟೊ 25 ರೂಪಾಯಿ ಪ್ರತಿ ಕಿಲೋ ಮಾರಾಟ ಮಾಡು', { role: 'farmer' })
  assert.equal(create.type, 'create_listing')
  assert.equal(create.crop, 'Tomato')
  assert.equal(create.quantityKg, 30)
  assert.equal(create.pricePerKg, 25)

  const quintal = parseVoiceCommand('5 ಕ್ವಿಂಟಾಲ್ ಈರುಳ್ಳಿ 30 ರೂಪಾಯಿ ಪ್ರತಿ ಕಿಲೋ ಪಟ್ಟಿ ಮಾಡು', { role: 'farmer' })
  assert.equal(quintal.type, 'create_listing')
  assert.equal(quintal.crop, 'Onion')
  assert.equal(quintal.quantityKg, 500)

  const priceEdit = parseVoiceCommand('ಟೊಮೆಟೊ ಬೆಲೆ 35ಕ್ಕೆ ಬದಲಾಯಿಸಿ', { role: 'farmer' })
  assert.equal(priceEdit.type, 'edit_listing')
  assert.equal(priceEdit.pricePerKg, 35)

  const qtyEdit = parseVoiceCommand('ಈರುಳ್ಳಿ ಪ್ರಮಾಣ 120 ಕಿಲೋಗೆ ಬದಲಾಯಿಸಿ', { role: 'farmer' })
  assert.equal(qtyEdit.type, 'edit_listing')
  assert.equal(qtyEdit.quantityKg, 120)

  const del = parseVoiceCommand('ಟೊಮೆಟೊ ಪಟ್ಟಿ ಅಳಿಸಿ', { role: 'farmer' })
  assert.equal(del.type, 'delete_listing')
  assert.equal(del.crop, 'Tomato')

  const cart = parseVoiceCommand('10 ಕಿಲೋ ಈರುಳ್ಳಿ ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಿ', { role: 'buyer' })
  assert.equal(cart.type, 'add_to_cart')
  assert.equal(cart.buyerOnly, false)
})

test('accented English misspellings still parse as a listing', () => {
  const cmd = parseVoiceCommand('add inventary 40 kilo tomatto, thirty rupees per kilo', { role: 'farmer' })
  assert.equal(cmd.type, 'create_listing')
  assert.equal(cmd.crop, 'Tomato')
  assert.equal(cmd.quantityKg, 40)
  assert.equal(cmd.pricePerKg, 30)
})

test('Kanglish (Kannada in Latin script) inventory commands parse', () => {
  const add = parseVoiceCommand('eerulli serisi 50 kilo, bele 32 rupayi', { role: 'farmer' })
  assert.equal(add.type, 'create_listing')
  assert.equal(add.crop, 'Onion')
  assert.equal(add.quantityKg, 50)
  assert.equal(add.pricePerKg, 32)

  const spoken = parseVoiceCommand('ondu quintal tomato serisi, bele iruvattu aidu rupayi', { role: 'farmer' })
  assert.equal(spoken.type, 'create_listing')
  assert.equal(spoken.quantityKg, 100)
  assert.equal(spoken.pricePerKg, 25)

  const del = parseVoiceCommand('tomato patti thegeduhaaki', { role: 'farmer' })
  assert.equal(del.type, 'delete_listing')
  assert.equal(del.crop, 'Tomato')

  const upd = parseVoiceCommand('tomato bele 35 rupayige badlayisi', { role: 'farmer' })
  assert.equal(upd.type, 'edit_listing')
  assert.equal(upd.pricePerKg, 35)
})

test('add variations: put up, upload, bare add, for sale, implied details', () => {
  const putUp = parseVoiceCommand('please put up 25 kilograms of potato for sale at 22 rupees', { role: 'farmer' })
  assert.equal(putUp.type, 'create_listing')
  assert.equal(putUp.crop, 'Potato')
  assert.equal(putUp.quantityKg, 25)
  assert.equal(putUp.pricePerKg, 22)

  const upload = parseVoiceCommand('upload new stock: 10 kg brinjal at 18 per kg', { role: 'farmer' })
  assert.equal(upload.type, 'create_listing')
  assert.equal(upload.crop, 'Brinjal')

  const bareAdd = parseVoiceCommand('add 30kg tomato at 25 rupees', { role: 'farmer' })
  assert.equal(bareAdd.type, 'create_listing')

  const implied = parseVoiceCommand('30 kilo tomato bele 35 rupayi', { role: 'farmer' })
  assert.equal(implied.type, 'create_listing')
  assert.equal(implied.pricePerKg, 35)
})

test('remove variations work with and without an inventory noun', () => {
  assert.deepEqual(
    (({ type, crop }) => ({ type, crop }))(parseVoiceCommand('delete tomato', { role: 'farmer' })),
    { type: 'delete_listing', crop: 'Tomato' },
  )
  assert.equal(parseVoiceCommand('take tomato listing offline', { role: 'farmer' }).type, 'delete_listing')
  assert.equal(parseVoiceCommand('clear onion from inventory', { role: 'farmer' }).type, 'delete_listing')
  assert.equal(parseVoiceCommand('ಟೊಮೆಟೊ ಪಟ್ಟಿಯನ್ನು ತೆಗೆದುಹಾಕಿಬಿಡಿ', { role: 'farmer' }).type, 'delete_listing')
  // "drop the price" is an edit, not a deletion
  const drop = parseVoiceCommand('drop tomato price to 20', { role: 'farmer' })
  assert.equal(drop.type, 'edit_listing')
  assert.equal(drop.pricePerKg, 20)
})

test('update variations: modify, increase, implicit labelled value', () => {
  const modify = parseVoiceCommand('modify onion rate to 35 rupees', { role: 'farmer' })
  assert.equal(modify.type, 'edit_listing')
  assert.equal(modify.crop, 'Onion')
  assert.equal(modify.pricePerKg, 35)

  const increase = parseVoiceCommand('increase tomato price to 40', { role: 'farmer' })
  assert.equal(increase.type, 'edit_listing')
  assert.equal(increase.pricePerKg, 40)

  const implicit = parseVoiceCommand('tomato bele 35', { role: 'farmer' })
  assert.equal(implicit.type, 'edit_listing')
  assert.equal(implicit.pricePerKg, 35)

  // A buyer asking the price stays a market-price lookup, not an edit.
  const ask = parseVoiceCommand('tomato bele eshtu?', { role: 'buyer' })
  assert.equal(ask.type, 'market_price')
})

test('spoken number words for quantity and price', () => {
  const cmd = parseVoiceCommand('sell fifty kilo banana at forty five rupees per kilo', { role: 'farmer' })
  assert.equal(cmd.type, 'create_listing')
  assert.equal(cmd.crop, 'Banana')
  assert.equal(cmd.quantityKg, 50)
  assert.equal(cmd.pricePerKg, 45)

  const compound = parseVoiceCommand('one hundred twenty kg onion at 32 rupees add inventory', { role: 'farmer' })
  assert.equal(compound.quantityKg, 120)

  const thousand = parseVoiceCommand('two thousand kilo rice sell at thirty rupees', { role: 'farmer' })
  assert.equal(thousand.quantityKg, 2000)
  assert.equal(thousand.pricePerKg, 30)

  const hindi = parseVoiceCommand('main 40 keelo tamatar bechna hai 30 rupaye kilo', { role: 'farmer' })
  assert.equal(hindi.type, 'create_listing')
  assert.equal(hindi.crop, 'Tomato')
  assert.equal(hindi.quantityKg, 40)
  assert.equal(hindi.pricePerKg, 30)
})

test('Hindi/Kannada script spoken numbers parse (no digits)', () => {
  const hi = parseVoiceCommand('पचास किलो आलू पच्चीस रुपये किलो बेचो', { role: 'farmer' })
  assert.equal(hi.type, 'create_listing')
  assert.equal(hi.crop, 'Potato')
  assert.equal(hi.quantityKg, 50)
  assert.equal(hi.pricePerKg, 25)

  const hiQty = parseVoiceCommand('दो सौ किलो टमाटर बेचो तीस रुपये किलो', { role: 'farmer' })
  assert.equal(hiQty.quantityKg, 200)
  assert.equal(hiQty.pricePerKg, 30)

  const hiQuintal = parseVoiceCommand('एक क्विंटल चावल बेचना है पचास रुपये किलो', { role: 'farmer' })
  assert.equal(hiQuintal.crop, 'Rice')
  assert.equal(hiQuintal.quantityKg, 100)
  assert.equal(hiQuintal.pricePerKg, 50)

  const kn = parseVoiceCommand('ಇಪ್ಪತ್ತೈದು ಕಿಲೋ ಟೊಮ್ಯಾಟೊ ಮಾರಾಟ ಮಾಡಿ ಮೂವತ್ತೈದು ರೂಪಾಯಿ ಕಿಲೋಗೆ', { role: 'farmer' })
  assert.equal(kn.type, 'create_listing')
  assert.equal(kn.crop, 'Tomato')
  assert.equal(kn.quantityKg, 25)
  assert.equal(kn.pricePerKg, 35)

  const knQuintal = parseVoiceCommand('ಒಂದು ಕ್ವಿಂಟಾಲ್ ಟೊಮ್ಯಾಟೊ ಮಾರಾಟ ಮಾಡಿ 30 ರೂಪಾಯಿ ಕಿಲೋಗೆ', { role: 'farmer' })
  assert.equal(knQuintal.quantityKg, 100)
  assert.equal(knQuintal.pricePerKg, 30)

  const knHundred = parseVoiceCommand('ನೂರೈವತ್ತು ಕಿಲೋ ಭತ್ತ ಮಾರಾಟ ಮಾಡಿ ನಲವತ್ತೈದು ರೂಪಾಯಿ ಕಿಲೋಗೆ', { role: 'farmer' })
  assert.equal(knHundred.crop, 'Rice')
  assert.equal(knHundred.quantityKg, 150)
  assert.equal(knHundred.pricePerKg, 45)
})

test('Hindi/Kannada polite stem verb forms still add to inventory', () => {
  const hi = parseVoiceCommand('टमाटर को सूची में जोड़ दीजिए, 50 किलो, 30 रुपये प्रति किलो', { role: 'farmer' })
  assert.equal(hi.type, 'create_listing')
  assert.equal(hi.crop, 'Tomato')

  const kn = parseVoiceCommand(
    'ನನ್ನ ಬಳಿ 50 ಕಿಲೋ ಟೊಮ್ಯಾಟೊ ಇದೆ ಅದನ್ನು ಮಾರಾಟ ಮಾಡಬೇಕು 30 ರೂಪಾಯಿ ಕಿಲೋಗೆ',
    { role: 'farmer' },
  )
  assert.equal(kn.type, 'create_listing')
  assert.equal(kn.crop, 'Tomato')
  assert.equal(kn.quantityKg, 50)
  assert.equal(kn.pricePerKg, 30)

  // "maarata madi" (sell) must not be stolen by the fuzzy update phrase
  // "maarpaatu maadi" (modify).
  const kanglish = parseVoiceCommand('50 kilo tomato marata madi 30 rupayi', { role: 'farmer' })
  assert.equal(kanglish.type, 'create_listing')
})

test('unrelated chat falls through to the assistant', () => {
  assert.equal(parseVoiceCommand('how does escrow work', { role: 'buyer' }), null)
  assert.equal(parseVoiceCommand('thank you very much', { role: 'farmer' }), null)
})
