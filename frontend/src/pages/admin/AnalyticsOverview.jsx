// Admin Portal — Marketplace Analytics Overview (GMV, orders, disputes)
import { useTranslation } from 'react-i18next'
import AnalyticsSection from '../../components/analytics/AnalyticsSection'
import { fetchAdminAnalytics } from '../../lib/marketApi'

function AnalyticsOverview() {
  const { t } = useTranslation(['admin', 'common'])

  return (
    <div className="space-y-6 pb-16">
      <div className="border-b border-hairline pb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('analytics.eyebrow')}</p>
        <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('analytics.title')}</h1>
        <p className="text-sm text-muted mt-1">{t('analytics.subtitle')}</p>
      </div>

      <AnalyticsSection fetchSummary={fetchAdminAnalytics} namespace="admin" />
    </div>
  )
}

export default AnalyticsOverview
