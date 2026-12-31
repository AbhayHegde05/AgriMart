// Pure parsing and display logic for the buyer negotiation assistant.

function finiteNumber(value) {
  if (value === null || value === undefined || String(value).trim() === '') return null
  const num = Number(value)
  return Number.isFinite(num) ? num : null
}

export function parseNegotiation(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  return {
    suggested_counter: finiteNumber(source.suggested_counter ?? source.suggestedCounter),
    rationale: String(source.rationale ?? '').trim(),
    market_median: finiteNumber(source.market_median ?? source.marketMedian),
  }
}

export function hasSuggestion(suggestion) {
  return Boolean(suggestion && suggestion.suggested_counter !== null && Number.isFinite(suggestion.suggested_counter))
}

// Where the counter sits between the buyer's offer and the asking price.
export function classifyCounter(counter, askingPrice, buyerOffer) {
  const value = finiteNumber(counter)
  const ask = finiteNumber(askingPrice)
  const offer = finiteNumber(buyerOffer)
  if (value === null) return 'unknown'
  if (ask !== null && offer !== null && ask !== offer) {
    const towardAsk = Math.abs(value - ask)
    const towardOffer = Math.abs(value - offer)
    if (towardAsk < towardOffer) return 'closer_to_asking'
    if (towardOffer < towardAsk) return 'closer_to_offer'
    return 'balanced'
  }
  if (ask !== null && value >= ask) return 'at_or_above_asking'
  if (offer !== null && value <= offer) return 'at_or_below_offer'
  return 'balanced'
}

export function formatCounterPrice(value) {
  const num = finiteNumber(value)
  if (num === null) return ''
  return `₹${num % 1 === 0 ? num.toFixed(0) : num.toFixed(2)}`
}

// The display record rendered inline under a cart line.
export function negotiationDisplay(raw, askingPrice, buyerOffer) {
  const suggestion = parseNegotiation(raw)
  if (!hasSuggestion(suggestion)) return null
  return {
    ...suggestion,
    counter_label: formatCounterPrice(suggestion.suggested_counter),
    median_label: suggestion.market_median === null ? '' : formatCounterPrice(suggestion.market_median),
    position: classifyCounter(suggestion.suggested_counter, askingPrice, buyerOffer),
  }
}
