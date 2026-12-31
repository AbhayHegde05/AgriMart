// Invoice shaping and printable/downloadable formatting for buyer orders.
// Formatting helpers stay pure; the browser helpers no-op outside a document
// context so node --test suites can exercise the text layout only.

function firstNonEmpty(...values) {
  for (const value of values) {
    if (value !== null && value !== undefined && String(value).trim() !== '') return value
  }
  return ''
}

function nameOf(entity) {
  if (!entity) return ''
  if (typeof entity === 'string') return entity
  return firstNonEmpty(entity.name, entity.full_name, entity.biz_name, entity.business_name, '')
}

function round(value) {
  const num = Number(value)
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : 0
}

export function normalizeInvoiceLineItem(item, index) {
  const qty = Number(item?.qty ?? item?.quantity ?? 0)
  const price = Number(item?.price_per_unit ?? item?.price_per_kg ?? item?.price ?? 0)
  const amount = Number(item?.amount ?? item?.total ?? (Number.isFinite(qty) && Number.isFinite(price) ? qty * price : 0))
  return {
    description: String(firstNonEmpty(item?.description, item?.crop_type, item?.name, `Item ${index + 1}`)),
    qty: Number.isFinite(qty) ? qty : 0,
    unit: String(firstNonEmpty(item?.unit, 'kg')),
    price: Number.isFinite(price) ? price : 0,
    amount: Number.isFinite(amount) ? amount : 0,
  }
}

export function normalizeInvoice(raw) {
  if (!raw || typeof raw !== 'object') return null
  const lineItems = Array.isArray(raw.line_items) ? raw.line_items : []
  const items = lineItems.map(normalizeInvoiceLineItem)
  // Also accept already-normalized invoices (buyer_name/farmer_name) so the
  // text/HTML formatters can re-run normalizeInvoice idempotently.
  return {
    invoice_number: String(firstNonEmpty(raw.invoice_number, raw.invoiceNumber, raw.order_id, 'INVOICE')),
    order_id: String(firstNonEmpty(raw.order_id, raw.orderId, '-')),
    buyer_name: String(firstNonEmpty(raw.buyer_name, raw.buyerName, nameOf(raw.buyer), '-')),
    farmer_name: String(firstNonEmpty(raw.farmer_name, raw.farmerName, nameOf(raw.farmer), '-')),
    line_items: items,
    subtotal: round(raw.subtotal ?? items.reduce((sum, item) => sum + item.amount, 0)),
    taxes: round(raw.taxes ?? raw.tax ?? 0),
    total: round(raw.total ?? (raw.subtotal ?? items.reduce((sum, item) => sum + item.amount, 0)) + (raw.taxes ?? raw.tax ?? 0)),
    issued_at: String(firstNonEmpty(raw.issued_at, raw.issuedAt, '')),
    currency: String(firstNonEmpty(raw.currency, 'INR')),
  }
}

export function formatMoney(value, currency = 'INR') {
  const symbol = currency === 'INR' ? '₹' : `${currency} `
  const num = round(value)
  return `${symbol}${num % 1 === 0 ? num.toFixed(0) : num.toFixed(2)}`
}

export function invoiceLineText(item) {
  return `${item.description} — ${item.qty} ${item.unit} × ${formatMoney(item.price)} = ${formatMoney(item.amount)}`
}

export function formatInvoiceText(invoice) {
  const data = normalizeInvoice(invoice)
  if (!data) return ''
  const lines = [
    `AgriMart Invoice ${data.invoice_number}`,
    `Order: ${data.order_id}`,
    `Buyer: ${data.buyer_name}`,
    `Farmer: ${data.farmer_name}`,
    ...(data.issued_at ? [`Issued: ${data.issued_at}`] : []),
    '',
    ...data.line_items.map(invoiceLineText),
    '',
    `Subtotal: ${formatMoney(data.subtotal, data.currency)}`,
    `Taxes: ${formatMoney(data.taxes, data.currency)}`,
    `Total: ${formatMoney(data.total, data.currency)}`,
  ]
  return lines.join('\n')
}

export function invoiceFileName(invoice) {
  const data = normalizeInvoice(invoice)
  if (!data) return 'invoice.txt'
  const slug = String(data.invoice_number)
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase() || 'invoice'
  return `agrimart-invoice-${slug}.txt`
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function invoiceHtml(invoice) {
  const data = normalizeInvoice(invoice)
  if (!data) return ''
  const rows = data.line_items
    .map(
      (item) =>
        `<tr><td>${escapeHtml(item.description)}</td><td class="num">${escapeHtml(item.qty)} ${escapeHtml(item.unit)}</td><td class="num">${escapeHtml(formatMoney(item.price, data.currency))}</td><td class="num">${escapeHtml(formatMoney(item.amount, data.currency))}</td></tr>`
    )
    .join('')
  return [
    '<!doctype html><html><head><meta charset="utf-8"><title>',
    escapeHtml(data.invoice_number),
    '</title><style>',
    'body{font-family:Georgia,serif;margin:32px;color:#1f2a1a}',
    'h1{font-size:20px;margin:0 0 4px}',
    'table{width:100%;border-collapse:collapse;margin-top:16px}',
    'th,td{padding:8px 10px;border-bottom:1px solid #d8d2c4;text-align:left;font-size:13px}',
    'th{font-size:11px;text-transform:uppercase;letter-spacing:.05em}',
    '.num{text-align:right;font-variant-numeric:tabular-nums}',
    '.totals{margin-top:16px;font-size:14px}',
    '</style></head><body>',
    `<h1>AgriMart Invoice ${escapeHtml(data.invoice_number)}</h1>`,
    `<p>Order: ${escapeHtml(data.order_id)}<br>Buyer: ${escapeHtml(data.buyer_name)}<br>Farmer: ${escapeHtml(data.farmer_name)}</p>`,
    '<table><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>',
    `<tbody>${rows}</tbody></table>`,
    `<p class="totals">Subtotal: ${escapeHtml(formatMoney(data.subtotal, data.currency))}<br>`,
    `Taxes: ${escapeHtml(formatMoney(data.taxes, data.currency))}<br>`,
    `<strong>Total: ${escapeHtml(formatMoney(data.total, data.currency))}</strong></p>`,
    '</body></html>',
  ].join('')
}

// Browser helpers: safe no-ops when the document APIs are unavailable.
export function downloadInvoice(invoice) {
  const text = formatInvoiceText(invoice)
  if (!text || typeof window === 'undefined' || typeof Blob === 'undefined') return false
  try {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = invoiceFileName(invoice)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  } catch {
    return false
  }
}

export function printInvoice(invoice) {
  const html = invoiceHtml(invoice)
  if (!html || typeof window === 'undefined') return false
  try {
    const frame = window.open('', '_blank', 'width=720,height=840')
    if (!frame) return false
    frame.document.write(html)
    frame.document.close()
    frame.focus()
    frame.print()
    return true
  } catch {
    return false
  }
}
