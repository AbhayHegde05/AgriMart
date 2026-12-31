// Shared analytics renderer for the farmer summary, buyer summary and admin
// overview endpoints. Metric labels resolve through the owning page namespace
// (analytics.metric.<key>) and fall back to a humanized key, so unknown backend
// fields still render instead of breaking the page.
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BarChart3 } from 'lucide-react'
import { shapeAnalytics, sparklineMax, seriesBarWidth, humanizeMetricKey } from '../../lib/analyticsShape'
import { formatLocalizedNumber } from '../../lib/i18nData'

export default function AnalyticsSection({ fetchSummary, namespace, titleKey = 'analytics.title', subtitleKey = 'analytics.subtitle', seriesTitleKey = 'analytics.seriesTitle', emptyKey = 'analytics.empty' }) {
  const { t, i18n } = useTranslation(namespace)
  const [data, setData] = useState(null)

  useEffect(() => {
    let active = true
    fetchSummary().then((raw) => {
      if (active && raw) setData(shapeAnalytics(raw))
    })
    return () => { active = false }
  }, [fetchSummary])

  if (!data) return null

  const max = sparklineMax(data.series)
  const fmt = (value) => (typeof value === 'number' ? formatLocalizedNumber(value, i18n.language) : String(value))

  return (
    <div className="plane-1 p-6 space-y-5">
      <div className="flex items-center gap-2">
        <BarChart3 className="w-5 h-5 text-canopy" strokeWidth={1.75} />
        <div>
          <h2 className="font-display text-lg font-semibold text-loam">{t(titleKey)}</h2>
          <p className="text-xs text-muted">{t(subtitleKey)}</p>
        </div>
      </div>

      {data.metrics.length === 0 && data.series.length === 0 ? (
        <p className="text-sm text-muted text-center py-4">{t(emptyKey)}</p>
      ) : (
        <>
          {data.metrics.length > 0 && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {data.metrics.map((metric) => (
                <div key={metric.key} className="p-3 bg-canvas border border-hairline rounded-xl">
                  <p className="text-[11px] uppercase tracking-wider text-muted font-semibold">
                    {t(`analytics.metric.${metric.key}`, { defaultValue: humanizeMetricKey(metric.key) })}
                  </p>
                  <p className="font-mono text-lg font-bold text-loam num-tabular mt-1">{fmt(metric.value)}</p>
                </div>
              ))}
            </div>
          )}

          {data.series.length > 0 && (
            <div className="space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t(seriesTitleKey)}
              </h3>
              {data.series.map((series) => (
                <div key={series.name} className="space-y-2">
                  <p className="text-xs font-semibold text-loam">{series.name}</p>
                  <div className="space-y-2">
                    {series.points.map((point) => (
                      <div key={point.label} className="space-y-1">
                        <div className="flex justify-between text-[11px]">
                          <span className="text-muted">{point.label}</span>
                          <span className="font-mono text-loam num-tabular">{fmt(point.value)}</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-oat overflow-hidden">
                          <div
                            className="h-full rounded-full bg-canopy"
                            style={{ width: `${seriesBarWidth(point, max)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {data.generated_at && (
            <p className="text-[11px] text-muted num-tabular">
              {t('analytics.generatedAt', { defaultValue: `Generated ${data.generated_at}` })}
            </p>
          )}
        </>
      )}
    </div>
  )
}
