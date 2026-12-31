import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  normalizeInvoice,
  normalizeInvoiceLineItem,
  formatMoney,
  formatInvoiceText,
  invoiceFileName,
  invoiceHtml,
  downloadInvoice,
  printInvoice,
} from '../src/lib/invoiceFormat.js'

test('invoice lines fill amount from qty and rate when missing', () => {
  const item = normalizeInvoiceLineItem({ description: 'Tomato', qty: 12, price_per_kg: 25 }, 0)
  assert.equal(item.description, 'Tomato')
  assert.equal(item.qty, 12)
  assert.equal(item.unit, 'kg')
  assert.equal(item.price, 25)
  assert.equal(item.amount, 300)
})

test('normalizeInvoice maps backend naming variants into one shape', () => {
  const invoice = normalizeInvoice({
    invoiceNumber: 'INV-77', orderId: 'ord-1',
    buyer: { biz_name: 'Metro Mart' }, farmer: { full_name: 'Ramesh Gowda' },
    line_items: [{ crop_type: 'Onion', quantity: 10, price_per_unit: 30 }],
    tax: 54,
  })
  assert.equal(invoice.invoice_number, 'INV-77')
  assert.equal(invoice.order_id, 'ord-1')
  assert.equal(invoice.buyer_name, 'Metro Mart')
  assert.equal(invoice.farmer_name, 'Ramesh Gowda')
  assert.equal(invoice.subtotal, 300)
  assert.equal(invoice.taxes, 54)
  assert.equal(invoice.total, 354)
  assert.equal(invoice.currency, 'INR')
  assert.equal(invoice.line_items[0].amount, 300)
  assert.equal(normalizeInvoice(null), null)
})

test('money and text formatting stay stable for whole and fractional totals', () => {
  assert.equal(formatMoney(2880), '₹2880')
  assert.equal(formatMoney(12.5), '₹12.50')
  assert.equal(formatMoney('n/a'), '₹0')
  assert.equal(formatMoney(10, 'USD'), 'USD 10')

  const invoice = normalizeInvoice({
    invoice_number: 'INV-9', order_id: 'ord-9',
    buyer: 'Metro Mart', farmer: 'Ramesh Gowda', issued_at: '2027-02-01',
    line_items: [{ description: 'Tomato', qty: 2, unit: 'kg', price: 24, amount: 48 }],
    subtotal: 48, taxes: 2, total: 50,
  })
  const text = formatInvoiceText(invoice)
  assert.ok(text.includes('AgriMart Invoice INV-9'))
  assert.ok(text.includes('Buyer: Metro Mart'))
  assert.ok(text.includes('Tomato — 2 kg × ₹24 = ₹48'))
  assert.ok(text.includes('Total: ₹50'))
  assert.equal(formatInvoiceText(null), '')
  // Formatting helpers re-normalize, so names must survive a second pass.
  assert.deepEqual(normalizeInvoice(invoice), invoice)
})

test('download and print file names escape unsafe characters', () => {
  const invoice = normalizeInvoice({ invoice_number: 'INV/2027 #42', order_id: 'ord-2', line_items: [] })
  assert.equal(invoiceFileName(invoice), 'agrimart-invoice-inv-2027-42.txt')
  assert.equal(invoiceFileName(null), 'invoice.txt')
})

test('browser export helpers are safe no-ops outside a document context', () => {
  assert.equal(downloadInvoice({ invoice_number: 'INV-1', line_items: [] }), false)
  assert.equal(printInvoice({ invoice_number: 'INV-1', line_items: [] }), false)
  const html = invoiceHtml({ invoice_number: 'INV-<2>', order_id: 'ord<3>', line_items: [] })
  assert.ok(html.includes('INV-&lt;2&gt;'))
  assert.ok(!html.includes('ord<3>'))
  assert.equal(invoiceHtml(null), '')
})
