// Shapes the /analytics/* payloads (farmer, buyer, admin) into a common
// render structure: metric entries plus normalized series with bar widths.

function metricValue(value) {
  if (typeof value === 'number') return value
  if (typeof value === 'boolean') return value
  if (value === null || value === undefined) return null
  const num = Number(value)
  return Number.isFinite(num) ? num : String(value)
}

function toNumber(value) {
  const num = Number(value)
  return Number.isFinite(num) ? num : 0
}

function pointLabel(point, index) {
  return String(
    point?.label ?? point?.x ?? point?.month ?? point?.date ?? point?.period ?? point?.name ?? index + 1
  )
}

function pointValue(point) {
  return toNumber(point?.value ?? point?.y ?? point?.amount ?? point?.total ?? point?.count ?? 0)
}

function normalizeSeriesEntry(entry, index) {
  if (Array.isArray(entry)) {
    return {
      name: `series_${index + 1}`,
      points: entry.map((point, i) => ({ label: pointLabel(point, i), value: pointValue(point) })),
    }
  }
  const rawPoints = Array.isArray(entry?.points)
    ? entry.points
    : Array.isArray(entry?.data)
      ? entry.data
      : Array.isArray(entry?.values)
        ? entry.values.map((value, i) => ({ label: i + 1, value }))
        : []
  return {
    name: String(entry?.name ?? entry?.label ?? entry?.title ?? `series_${index + 1}`),
    points: rawPoints.map((point, i) => ({ label: pointLabel(point, i), value: pointValue(point) })),
  }
}

export function shapeAnalytics(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const rawMetrics = source.metrics && typeof source.metrics === 'object' ? source.metrics : {}
  const metrics = Object.keys(rawMetrics)
    .map((key) => ({ key, value: metricValue(rawMetrics[key]) }))
    .filter((entry) => entry.value !== null)
  const rawSeries = Array.isArray(source.series) ? source.series : []
  const series = rawSeries.map(normalizeSeriesEntry).filter((entry) => entry.points.length > 0)
  return {
    metrics,
    series,
    generated_at: String(source.generated_at ?? source.generatedAt ?? ''),
  }
}

// Largest point value across every series, used to size Tailwind bars.
export function sparklineMax(series) {
  let max = 0
  for (const entry of series || []) {
    for (const point of entry.points || []) {
      if (point.value > max) max = point.value
    }
  }
  return max
}

export function seriesBarWidth(point, max) {
  const ceiling = toNumber(max)
  if (ceiling <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((toNumber(point?.value) / ceiling) * 100)))
}

// Humanizes unknown metric keys (for backend fields without translations).
export function humanizeMetricKey(key) {
  return String(key)
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim()
}
