// Admin Portal — Platform Metrics & Marketplace Operations Overview
// Data comes from the FastAPI admin router (GET /admin/overview).
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchAdminOverview } from '../../lib/adminApi'
import {
  translateCrop,
  translateDistrict,
  formatLocalizedNumber,
} from '../../lib/i18nData'
import {
  Users, ShoppingBag, IndianRupee, ShieldCheck, AlertTriangle,
  TrendingUp, Package, CheckCircle2, Shield, RefreshCw, Tractor, Building2
} from 'lucide-react'

const EMPTY_METRICS = {
  totalUsers: 0,
  totalFarmers: 0,
  verifiedFarmers: 0,
  totalBuyers: 0,
  activeListings: 0,
  totalOrders: 0,
  completedOrders: 0,
  pendingOrders: 0,
  gmv: 0,
  escrowLocked: 0,
  avgTrustScore: 0,
  cropDistribution: [],
  districtVolume: []
}

function SystemMetrics() {
  const { t, i18n } = useTranslation(['admin', 'common'])
  const { t: td } = useTranslation('data')
  const [metrics, setMetrics] = useState(EMPTY_METRICS)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [sourceMode, setSourceMode] = useState('live')

  useEffect(() => {
    fetchMetrics()
  }, [])

  const fetchMetrics = async () => {
    setLoading(true)
    setFailed(false)
    try {
      const overview = await fetchAdminOverview()
      setMetrics({
        totalUsers: overview.total_users || 0,
        totalFarmers: overview.farmers?.total || 0,
        verifiedFarmers: overview.farmers?.verified || 0,
        totalBuyers: overview.buyers?.total || 0,
        activeListings: overview.listings?.active || 0,
        totalOrders: overview.orders?.total || 0,
        completedOrders: overview.orders?.completed || 0,
        pendingOrders: overview.orders?.pending || 0,
        gmv: overview.orders?.gmv || 0,
        escrowLocked: overview.escrow_locked || 0,
        avgTrustScore: overview.avg_trust_score || 0,
        cropDistribution: overview.crop_distribution || [],
        districtVolume: overview.district_volume || []
      })
      setSourceMode('live')
    } catch {
      setFailed(true)
      setSourceMode('error')
    } finally {
      setLoading(false)
    }
  }

  const kpiCards = [
    { label: t('metrics.kpi.gmv'), value: `₹${formatLocalizedNumber(metrics.gmv, i18n.language)}`, icon: IndianRupee, tone: 'text-canopy' },
    { label: t('metrics.kpi.escrowLocked'), value: `₹${formatLocalizedNumber(metrics.escrowLocked, i18n.language)}`, icon: Shield, tone: 'text-terracotta' },
    { label: t('metrics.kpi.registeredFarmers'), value: formatLocalizedNumber(metrics.totalFarmers, i18n.language), sub: t('metrics.verifiedCount', { verified: formatLocalizedNumber(metrics.verifiedFarmers, i18n.language) }), icon: Tractor, tone: 'text-canopy' },
    { label: t('metrics.kpi.wholesaleBuyers'), value: formatLocalizedNumber(metrics.totalBuyers, i18n.language), icon: Building2, tone: 'text-loam' },
    { label: t('metrics.kpi.activeLots'), value: formatLocalizedNumber(metrics.activeListings, i18n.language), icon: ShoppingBag, tone: 'text-canopy' },
    { label: t('metrics.kpi.completedSettlements'), value: formatLocalizedNumber(metrics.completedOrders, i18n.language), sub: t('metrics.inFlightCount', { pending: formatLocalizedNumber(metrics.pendingOrders, i18n.language) }), icon: CheckCircle2, tone: 'text-status-verified' },
    { label: t('metrics.kpi.avgTrust'), value: `${formatLocalizedNumber(metrics.avgTrustScore, i18n.language)}/100`, icon: ShieldCheck, tone: 'text-status-verified' },
    { label: t('metrics.kpi.totalOrders'), value: formatLocalizedNumber(metrics.totalOrders, i18n.language), icon: Package, tone: 'text-loam' }
  ]

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('metrics.eyebrow')}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('metrics.title')}</h1>
          <p className="text-sm text-muted mt-1">
            {t('metrics.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <span className="px-3 py-1.5 rounded-lg bg-oat border border-hairline text-xs font-medium text-loam">
            {sourceMode === 'live' ? t('metrics.liveSync') : t('metrics.snapshot')}
          </span>
          <button
            type="button"
            onClick={fetchMetrics}
            disabled={loading}
            className="px-3.5 py-2 rounded-lg border border-hairline bg-surface hover:bg-oat text-xs font-medium text-loam inline-flex items-center gap-1.5 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            {t('common:actions.refresh')}
          </button>
        </div>
      </div>

      {failed && (
        <div role="alert" className="plane-1 p-5 bg-status-dispute/5 border-status-dispute/20">
          <p className="text-sm text-status-dispute">{t('metrics.loadError')}</p>
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon
          return (
            <div key={kpi.label} className="plane-1 p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted">{kpi.label}</span>
                <div className="w-8 h-8 rounded-lg bg-oat flex items-center justify-center">
                  <Icon className={`w-4 h-4 ${kpi.tone}`} strokeWidth={1.75} />
                </div>
              </div>
              <p className="font-mono text-2xl font-bold text-loam num-tabular">{kpi.value}</p>
              {kpi.sub && <p className="text-xs text-muted num-tabular">{kpi.sub}</p>}
            </div>
          )
        })}
      </div>

      {/* Distribution & Regional Volume Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="plane-1 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-loam">{t('metrics.cropMixTitle')}</h2>
              <p className="text-xs text-muted mt-0.5">{t('metrics.cropMixSubtitle')}</p>
            </div>
            <TrendingUp className="w-5 h-5 text-canopy" strokeWidth={1.75} />
          </div>

          <div className="space-y-4">
            {metrics.cropDistribution.length === 0 && !loading && (
              <p className="text-sm text-muted">{t('metrics.empty')}</p>
            )}
            {metrics.cropDistribution.map((row) => (
              <div key={row.crop} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-loam">{translateCrop(td, row.crop)}</span>
                  <span className="font-mono text-muted num-tabular">{t('metrics.lotsShare', { lots: formatLocalizedNumber(row.count, i18n.language), share: formatLocalizedNumber(row.share, i18n.language) })}</span>
                </div>
                <div className="h-2.5 rounded-full bg-oat overflow-hidden">
                  <div
                    className="h-full rounded-full bg-canopy transition-all duration-300"
                    style={{ width: `${Math.min(100, row.share)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="plane-1 p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-xl font-semibold text-loam">{t('metrics.districtsTitle')}</h2>
              <p className="text-xs text-muted mt-0.5">{t('metrics.districtsSubtitle')}</p>
            </div>
            <Users className="w-5 h-5 text-terracotta" strokeWidth={1.75} />
          </div>

          <div className="space-y-3">
            {metrics.districtVolume.length === 0 && !loading && (
              <p className="text-sm text-muted">{t('metrics.empty')}</p>
            )}
            {metrics.districtVolume.map((row, idx) => (
              <div key={row.district} className="flex items-center justify-between p-3 rounded-lg bg-oat/70 border border-hairline">
                <div className="flex items-center gap-3">
                  <span className="w-6 h-6 rounded-md bg-surface border border-hairline flex items-center justify-center font-mono text-xs font-semibold text-loam num-tabular">
                    {idx + 1}
                  </span>
                  <span className="text-sm font-medium text-loam">{translateDistrict(td, row.district)}</span>
                </div>
                <span className="font-mono text-sm font-semibold text-canopy num-tabular">
                  ₹{formatLocalizedNumber(row.gmv, i18n.language)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Compliance Notice */}
      <div className="plane-1 p-5 bg-oat flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-terracotta shrink-0 mt-0.5" strokeWidth={1.75} />
          <div>
            <p className="text-sm font-semibold text-loam">{t('metrics.complianceTitle')}</p>
            <p className="text-xs text-muted mt-0.5">
              {t('metrics.complianceDesc')}
            </p>
          </div>
        </div>
        <span className="text-xs font-mono font-medium text-status-verified shrink-0">
          {t('metrics.totalAccounts', { total: formatLocalizedNumber(metrics.totalUsers, i18n.language) })}
        </span>
      </div>
    </div>
  )
}

export default SystemMetrics
