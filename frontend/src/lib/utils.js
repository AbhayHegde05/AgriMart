export function cn(...inputs) {
  return inputs.filter(Boolean).join(' ')
}

// Pass the active i18n.language as the last argument so numbers and dates
// render in the correct script (native digits for hi/kn). Falls back to
// 'en-IN' when omitted.
function resolveLocale(language) {
  const code = (language || 'en').split(/[-_]/)[0]
  if (code === 'hi') return 'hi-IN-u-nu-deva'
  if (code === 'kn') return 'kn-IN-u-nu-knda'
  return 'en-IN'
}

export function formatCurrency(amount, currency = 'INR', language) {
  return new Intl.NumberFormat(resolveLocale(language), {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function formatNumber(num, language) {
  return new Intl.NumberFormat(resolveLocale(language)).format(num)
}

export function formatDate(date, options = {}, language) {
  return new Intl.DateTimeFormat(resolveLocale(language), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    ...options,
  }).format(new Date(date))
}

export function formatDateTime(date, language) {
  return formatDate(date, { hour: '2-digit', minute: '2-digit' }, language)
}

export function truncate(str, length = 50) {
  if (!str) return ''
  return str.length > length ? `${str.slice(0, length)}...` : str
}

export function getInitials(name) {
  return name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

export function generateId() {
  return Math.random().toString(36).substring(2, 10)
}

export function debounce(fn, delay) {
  let timeoutId
  return (...args) => {
    clearTimeout(timeoutId)
    timeoutId = setTimeout(() => fn(...args), delay)
  }
}

export function throttle(fn, limit) {
  let inThrottle
  return (...args) => {
    if (!inThrottle) {
      fn(...args)
      inThrottle = true
      setTimeout(() => inThrottle = false, limit)
    }
  }
}
