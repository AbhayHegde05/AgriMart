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
    // Preserve server-supplied fields transparently
    is_test: Boolean(raw.is_test),
    payment: raw.payment ?? null,
    order_status: String(firstNonEmpty(raw.order_status, '')),
    district: String(firstNonEmpty(raw.district, '')),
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

function formatDate(isoString) {
  if (!isoString) return '—'
  try {
    return new Date(isoString).toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', timeZoneName: 'short',
    })
  } catch {
    return isoString
  }
}

export function invoiceHtml(invoice) {
  const data = normalizeInvoice(invoice)
  if (!data) return ''
  const isDemo = data.is_test
  const paymentId = data.payment?.razorpay_payment_id || ''
  const escrowStatus = data.payment?.escrow_status || ''
  const paidAt = data.payment?.paid_at || ''

  const demoWarningRow = isDemo ? `
    <tr class="demo-row">
      <td colspan="4" style="background:#fffbe6;border:1.5px dashed #d97706;color:#92400e;
        font-size:11px;text-align:center;padding:8px;letter-spacing:.03em;font-weight:600;">
        ⚠ TEST MODE — This is a demo invoice generated in Razorpay test environment.
        No real payment was captured. Not valid for accounting or tax purposes.
      </td>
    </tr>` : ''

  const paymentRows = data.payment ? `
    <tr><td style="color:#666;font-size:11px">Payment Reference</td>
        <td colspan="3" style="font-family:monospace;font-size:11px">${escapeHtml(paymentId) || '—'}</td></tr>
    <tr><td style="color:#666;font-size:11px">Escrow Status</td>
        <td colspan="3" style="font-size:11px">${escapeHtml(escrowStatus) || '—'}</td></tr>
    <tr><td style="color:#666;font-size:11px">Paid At</td>
        <td colspan="3" style="font-size:11px">${escapeHtml(formatDate(paidAt))}</td></tr>
  ` : ''

  const rows = data.line_items
    .map(
      (item) =>
        `<tr>
          <td>${escapeHtml(item.description)}</td>
          <td class="num">${escapeHtml(String(item.qty))} ${escapeHtml(item.unit)}</td>
          <td class="num">${escapeHtml(formatMoney(item.price, data.currency))}</td>
          <td class="num">${escapeHtml(formatMoney(item.amount, data.currency))}</td>
        </tr>`
    )
    .join('')

  const demoWatermark = isDemo ? `
    <div style="position:fixed;top:38%;left:50%;transform:translate(-50%,-50%) rotate(-35deg);
      font-size:72px;font-weight:900;color:rgba(217,119,6,0.12);
      pointer-events:none;user-select:none;white-space:nowrap;z-index:0;">
      DEMO
    </div>` : ''

  return [
    '<!doctype html><html><head><meta charset="utf-8">',
    `<title>${escapeHtml(data.invoice_number)}${isDemo ? ' [DEMO]' : ''}</title>`,
    '<style>',
    '@page{size:A4;margin:20mm}',
    'body{font-family:Georgia,serif;margin:0;color:#1f2a1a;position:relative}',
    '.header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:24px;border-bottom:2px solid #2d5a1b;padding-bottom:16px}',
    '.logo{font-size:22px;font-weight:700;color:#2d5a1b;letter-spacing:-.5px}',
    '.logo span{color:#d97706}',
    '.invoice-meta{text-align:right;font-size:12px;color:#666}',
    '.invoice-meta .num{font-family:monospace;font-size:14px;color:#1f2a1a;font-weight:700}',
    isDemo ? '.demo-banner{background:#fffbe6;border:2px dashed #d97706;color:#92400e;font-size:12px;padding:10px 14px;border-radius:6px;margin-bottom:16px;font-weight:600;text-align:center;}' : '',
    '.parties{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:20px}',
    '.party-box{background:#f8f6f1;border-radius:6px;padding:12px;font-size:12px}',
    '.party-box strong{display:block;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#666;margin-bottom:4px}',
    'table{width:100%;border-collapse:collapse;margin-top:4px}',
    'th,td{padding:8px 10px;border-bottom:1px solid #d8d2c4;text-align:left;font-size:12px}',
    'th{font-size:10px;text-transform:uppercase;letter-spacing:.06em;background:#f8f6f1;color:#666}',
    '.num{text-align:right;font-variant-numeric:tabular-nums;font-family:Georgia,serif}',
    '.totals-row td{border-bottom:none;font-size:13px}',
    '.total-row td{border-top:2px solid #2d5a1b;font-size:15px;font-weight:700;color:#2d5a1b}',
    '.footer{margin-top:32px;font-size:10px;color:#999;border-top:1px solid #d8d2c4;padding-top:12px;text-align:center}',
    '@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}',
    '</style></head><body>',
    demoWatermark,
    '<div class="header">',
    '<div>',
    `<div class="logo">Agri<span>Mart</span></div>`,
    '<div style="font-size:11px;color:#666;margin-top:2px">Karnataka Agricultural Marketplace</div>',
    '</div>',
    '<div class="invoice-meta">',
    `<div class="num">${escapeHtml(data.invoice_number)}</div>`,
    `<div>Issued: ${escapeHtml(formatDate(data.issued_at))}</div>`,
    data.district ? `<div>District: ${escapeHtml(data.district)}</div>` : '',
    '</div>',
    '</div>',
    isDemo ? `<div class="demo-banner">⚠ TEST / DEMO INVOICE — Razorpay test mode. No real funds were captured. Not valid for tax or accounting.</div>` : '',
    '<div class="parties">',
    `<div class="party-box"><strong>Buyer</strong>${escapeHtml(data.buyer_name)}</div>`,
    `<div class="party-box"><strong>Farmer / Supplier</strong>${escapeHtml(data.farmer_name)}</div>`,
    '</div>',
    '<table>',
    '<thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>',
    `<tbody>${rows}`,
    demoWarningRow,
    paymentRows,
    '</tbody>',
    '<tfoot>',
    `<tr class="totals-row"><td colspan="3" style="text-align:right;color:#666;font-size:11px">Subtotal</td><td class="num">${escapeHtml(formatMoney(data.subtotal, data.currency))}</td></tr>`,
    `<tr class="totals-row"><td colspan="3" style="text-align:right;color:#666;font-size:11px">Taxes</td><td class="num">${escapeHtml(formatMoney(data.taxes, data.currency))}</td></tr>`,
    `<tr class="total-row"><td colspan="3" style="text-align:right">Total</td><td class="num">${escapeHtml(formatMoney(data.total, data.currency))}</td></tr>`,
    '</tfoot>',
    '</table>',
    '<div class="footer">',
    isDemo
      ? 'This document was generated in test mode and has no legal or financial standing. | AgriMart — Demo Environment'
      : 'AgriMart — Karnataka Agricultural Marketplace | Escrow-protected transactions',
    '</div>',
    '</body></html>',
  ].join('')
}

/**
 * Open the invoice in a new print window and trigger the browser's print/Save-as-PDF dialog.
 * Labels test invoices as DEMO. Does not send data externally.
 * Returns true if the window opened successfully.
 */
export function generateDemoPdfInvoice(invoice) {
  const html = invoiceHtml(invoice)
  if (!html || typeof window === 'undefined') return false
  try {
    const frame = window.open('', '_blank', 'width=800,height=1050,menubar=no,toolbar=no')
    if (!frame) return false
    frame.document.write(html)
    frame.document.close()
    // Let the browser render before triggering print
    frame.addEventListener('load', () => {
      frame.focus()
      frame.print()
    })
    // Fallback for browsers that fire load before we attach the listener
    setTimeout(() => {
      try { frame.focus(); frame.print() } catch { /* already printed */ }
    }, 400)
    return true
  } catch {
    return false
  }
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
