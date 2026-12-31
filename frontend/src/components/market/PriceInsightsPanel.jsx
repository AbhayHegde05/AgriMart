// Reusable APMC price-discovery panel shared by the buyer market catalog and
// the farmer create-listing form. Renders nothing when the crop is missing or
// the insights request degrades, so both pages stay usable offline.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { TrendingUp } from 'lucide-react'
import { fetchPriceInsights } from '../../lib/marketApi'
import { formatLocalizedNumber } from '../../lib/i18nData'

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

export default function PriceInsightsPanel({ cropType, district }) {
  const { t, i18n } = useTranslation('common')
  const [insight, setInsight] = useState(null)
  const crop = String(cropType || '').trim()
  const districtValue = String(district || '').trim()

  useEffect(() => {
    let active = true
    setInsight(null)
    if (!crop) return undefined
    fetchPriceInsights(crop, districtValue || undefined).then((raw) => {
      if (!active) return
      const shaped = insightRow(raw)
      if (shaped && (!shaped.crop_type || shaped.crop_type.toLowerCase() === crop.toLowerCase())) {
        setInsight(shaped)
      }
    })
    return () => { active = false }
  }, [crop, districtValue])

  if (!insight) return null

  const fmt = (value) => formatLocalizedNumber(value, i18n.language)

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
      {insight.sample_count !== null && (
        <p className="text-xs text-muted num-tabular">
          {t('priceInsights.samples', { count: fmt(insight.sample_count) })}
        </p>
      )}
    </div>
  )
}
