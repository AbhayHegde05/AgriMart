// Reusable APMC price-discovery panel shared by the buyer market catalog and
// the farmer create-listing form. Renders nothing when the crop is missing or
// the insights request degrades, so both pages stay usable offline.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TrendingUp } from 'lucide-react'
import { fetchPriceInsights, fetchPriceTrends } from '../../lib/marketApi'
import { formatLocalizedNumber, formatLocalizedDate } from '../../lib/i18nData'

function insightRow(raw) {
  if (!raw || typeof raw !== 'object') return null
  const median = Number(raw.median_price)
  if (!Number.isFinite(median)) return null
  const pick = (value) => {
    const num = Number(value)
    return Number.isFinite(num) ? num : null
  }
  return {
    crop_type: raw.crop_type ?? '',
    district: raw.district ?? '',
    median,
    min: pick(raw.min_price),
    max: pick(raw.max_price),
    suggestion_low: pick(raw.suggestion_low),
    suggestion_high: pick(raw.suggestion_high),
    sample_count: pick(raw.sample_count),
    currency: raw.currency ?? 'INR',
  }
}

function TrendSparkline({ points, t, i18n }) {
  const values = points.map((p) => Number(p.median_price)).filter((v) => Number.isFinite(v))
  if (values.length < 2) return null
  const width = 260
  const height = 64
  const pad = 6
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const coords = values.map((v, idx) => {
    const x = pad + (idx * (width - pad * 2)) / (values.length - 1)
    const y = height - pad - ((v - min) / span) * (height - pad * 2)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
  const fmt = (v) => formatLocalizedNumber(v, i18n.language)
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-[11px] text-muted num-tabular">
        <span>{t('priceInsights.trendTitle')}</span>
        <span>₹{fmt(values[values.length - 1])} · {t('priceInsights.trendRange', { min: fmt(min), max: fmt(max) })}</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-16" role="img" aria-label={t('priceInsights.trendTitle')}>
        <polyline points={coords} fill="none" style={{ stroke: 'var(--color-canopy)' }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <div className="flex justify-between text-[10px] text-muted num-tabular">
        <span>{formatLocalizedDate(points[0].label, i18n.language)}</span>
        <span>{formatLocalizedDate(points[points.length - 1].label, i18n.language)}</span>
      </div>
    </div>
  )
}

export default function PriceInsightsPanel({ cropType, district, price }) {
  const { t, i18n } = useTranslation('common')
  const [insight, setInsight] = useState(null)
  const [trendPoints, setTrendPoints] = useState([])
  const crop = String(cropType || '').trim()
  const districtValue = String(district || '').trim()

  useEffect(() => {
    let active = true
    setInsight(null)
    setTrendPoints([])
    if (!crop) return undefined
    fetchPriceInsights(crop, districtValue || undefined).then((raw) => {
      if (!active) return
      const shaped = insightRow(raw)
      if (shaped && (!shaped.crop_type || shaped.crop_type.toLowerCase() === crop.toLowerCase())) {
        setInsight(shaped)
      }
    })
    fetchPriceTrends(crop, districtValue || undefined).then((raw) => {
      if (!active) return
      const points = Array.isArray(raw?.points) ? raw.points : []
      if (points.length >= 2) setTrendPoints(points)
    })
    return () => { active = false }
  }, [crop, districtValue])

  if (!insight) return null

  const fmt = (value) => formatLocalizedNumber(value, i18n.language)
  const enteredPrice = Number(price)
  const hasPrice = Number.isFinite(enteredPrice) && enteredPrice > 0 && insight.median > 0
  const vsPct = hasPrice ? Math.round(((enteredPrice - insight.median) / insight.median) * 100) : null
  const verdict = !hasPrice ? null
    : Math.abs(vsPct) <= 10 ? { key: 'fair', cls: 'bg-status-verified/10 border-status-verified/25 text-status-verified' }
    : vsPct > 40 ? { key: 'veryHigh', cls: 'bg-status-dispute/10 border-status-dispute/25 text-status-dispute' }
    : vsPct > 0 ? { key: 'high', cls: 'bg-status-escrow/10 border-status-escrow/25 text-status-escrow' }
    : vsPct < -40 ? { key: 'veryLow', cls: 'bg-status-dispute/10 border-status-dispute/25 text-status-dispute' }
    : { key: 'low', cls: 'bg-status-escrow/10 border-status-escrow/25 text-status-escrow' }

  return (
    <div className="plane-1 p-5 space-y-3 bg-oat">
      <div className="flex items-center gap-2">
        <TrendingUp className="w-4 h-4 text-canopy" strokeWidth={1.75} />
        <h2 className="text-sm font-semibold text-loam">{t('priceInsights.title')}</h2>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3 bg-surface border border-hairline rounded-xl">
          <p className="text-[11px] uppercase tracking-wider text-muted font-semibold">
            {t('priceInsights.median')}
          </p>
          <p className="font-mono text-lg font-bold text-canopy num-tabular">₹{fmt(insight.median)}</p>
        </div>
        <div className="p-3 bg-surface border border-hairline rounded-xl">
          <p className="text-[11px] uppercase tracking-wider text-muted font-semibold">
            {t('priceInsights.range')}
          </p>
          <p className="font-mono text-lg font-bold text-loam num-tabular">
            {insight.min !== null && insight.max !== null
              ? `₹${fmt(insight.min)} – ₹${fmt(insight.max)}`
              : '—'}
          </p>
        </div>
        <div className="p-3 bg-surface border border-hairline rounded-xl">
          <p className="text-[11px] uppercase tracking-wider text-muted font-semibold">
            {t('priceInsights.band')}
          </p>
          <p className="font-mono text-lg font-bold text-loam num-tabular">
            {insight.suggestion_low !== null && insight.suggestion_high !== null
              ? `₹${fmt(insight.suggestion_low)} – ₹${fmt(insight.suggestion_high)}`
              : '—'}
          </p>
        </div>
      </div>
      {verdict && (
        <p className={`text-xs font-semibold px-3 py-2 rounded-lg border num-tabular ${verdict.cls}`}>
          {t(`priceInsights.fair.${verdict.key}`, { price: fmt(enteredPrice), median: fmt(insight.median), pct: fmt(Math.abs(vsPct)) })}
        </p>
      )}
      <TrendSparkline points={trendPoints} t={t} i18n={i18n} />
      {insight.sample_count !== null && (
        <p className="text-xs text-muted num-tabular">
          {t('priceInsights.samples', { count: fmt(insight.sample_count) })}
        </p>
      )}
    </div>
  )
}
