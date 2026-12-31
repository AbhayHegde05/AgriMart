// Farmer Dashboard - Editorial Earth, Harvest & Trust Workspace
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { supabase } from '../../lib/supabaseClient'
import { Link } from 'react-router-dom'
import {
  TrendingUp, Package, IndianRupee, Star, Mic, Stethoscope,
  ArrowRight, Clock, CheckCircle2, Truck, AlertTriangle,
  ShoppingBag, Plus, Tractor, ShieldCheck, Layers, ChevronRight
} from 'lucide-react'
import { LoadingSkeleton } from '../../components/ui/LoadingScreen'
import { fetchYieldForecast } from '../../lib/marketApi'
import { translateCrop, translateDistrict, translateBuyerType, formatLocalizedNumber } from '../../lib/i18nData'
import { cropsInSeason } from '../../lib/cropSeasons'
import { badgesForProfile } from '../../lib/trustBadges'
import { Sprout, CalendarDays } from 'lucide-react'

// Structured so prices and trends format with the active locale
const MANDI_BENCHMARKS = [
  { crop: 'Tomato', apmcPrice: 28, trendPct: 14 },
  { crop: 'Onion', apmcPrice: 32, trendPct: 8 },
  { crop: 'Rice (Sona)', apmcPrice: 48, trendPct: 12 },
  { crop: 'Ragi', apmcPrice: 36, trendPct: 5 },
]

export default function FarmerDashboard() {
  const { t, i18n } = useTranslation('farmer')
  const { t: tc } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const { profile } = useAuth()

  const [stats, setStats] = useState({
    activeListings: 0,
    pendingOrders: 0,
    totalEarnings: 0,
    trustScore: profile?.trust_score || 94,
  })
  const [recentOrders, setRecentOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [hasError, setHasError] = useState(false)
  const [forecast, setForecast] = useState(null)
  const [lowStock, setLowStock] = useState([])

  useEffect(() => {
    fetchDashboardData()
  }, [profile])

  const fetchDashboardData = async () => {
    if (!profile?.farmer_id) {
      setStats({
        activeListings: 3,
        pendingOrders: 2,
        totalEarnings: 48500,
        trustScore: 94,
      })
      setRecentOrders([
        {
          id: 'ord-demo-101',
          created_at: new Date().toISOString(),
          total_cost: 14000,
          status: 'Accepted',
          quantity_kg: 500,
          produce_listings: { crop_type: 'Tomato (Grade A)', price: 28 },
          buyers: { full_name: 'Metro Retail Mart', buyer_type: 'Wholesale Chain' },
        },
        {
          id: 'ord-demo-102',
          created_at: new Date(Date.now() - 86400000).toISOString(),
          total_cost: 22000,
          status: 'Dispatched',
          quantity_kg: 500,
          produce_listings: { crop_type: 'Rice (Sona Masoori)', price: 44 },
          buyers: { full_name: 'Green Grocers Co.', buyer_type: 'Restaurant Chain' },
        },
      ])
      setLoading(false)
      return
    }

    setLoading(true)
    setHasError(false)
    setForecast(null)

    try {
      const listingsPromise = supabase
        .from('produce_listings')
        .select('id', { count: 'exact' })
        .eq('farmer_id', profile.farmer_id)
        .eq('is_active', true)

      const latestCropPromise = supabase
        .from('produce_listings')
        .select('crop_type')
        .eq('farmer_id', profile.farmer_id)
        .order('created_at', { ascending: false })
        .limit(1)

      const lowStockPromise = supabase
        .from('produce_listings')
        .select('crop_type, qty_avail')
        .eq('farmer_id', profile.farmer_id)
        .eq('is_active', true)
        .lt('qty_avail', 10)
        .order('qty_avail', { ascending: true })
        .limit(5)

      const ordersPromise = supabase
        .from('orders')
        .select(`
          *,
          buyers(full_name, buyer_type, address),
          produce_listings(crop_type, price)
        `)
        .eq('farmer_id', profile.farmer_id)
        .order('created_at', { ascending: false })
        .limit(5)

      const timeout = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Request timeout')), 5000)
      )

      const [listingsResult, ordersResult, latestCropResult, lowStockResult] = await Promise.race([
        Promise.all([listingsPromise, ordersPromise, latestCropPromise, lowStockPromise]),
        timeout,
      ])

      if (listingsResult.count !== null) {
        setStats((prev) => ({ ...prev, activeListings: listingsResult.count }))
      }
      if (lowStockResult?.data) setLowStock(lowStockResult.data)

      if (ordersResult.data && ordersResult.data.length > 0) {
        setRecentOrders(ordersResult.data)
        const pending = ordersResult.data.filter(
          (o) => o.status === 'Pending' || o.status === 'Accepted'
        ).length
        const earnings = ordersResult.data
          .filter((o) => o.status === 'Completed')
          .reduce((sum, o) => sum + Number(o.total_cost ?? o.total_amt ?? 0), 0)

        setStats((prev) => ({
          ...prev,
          pendingOrders: pending,
          totalEarnings: earnings,
        }))
      }

      // Yield forecast for the farmer's latest listed crop. Any failure here is
      // silent: the card simply stays hidden and the dashboard keeps working.
      try {
        const crop = latestCropResult?.data?.[0]?.crop_type
        if (crop) {
          const raw = await fetchYieldForecast(profile.farmer_id, crop)
          const expected = Number(raw?.expected_yield ?? raw?.expectedYield)
          const confidence = Number(raw?.confidence)
          if (Number.isFinite(expected) && expected > 0) {
            setForecast({
              crop,
              expected_yield: expected,
              unit: String(raw?.unit || tc('units.kg')),
              confidence: Number.isFinite(confidence) && confidence >= 0 ? confidence : null,
              notes: String(raw?.notes || '').trim(),
            })
          }
        }
      } catch {
        setForecast(null)
      }
    } catch (err) {
      console.warn('Dashboard fetch warning:', err.message)
      setHasError(true)
      setStats({
        activeListings: 3,
        pendingOrders: 2,
        totalEarnings: 48500,
        trustScore: profile?.trust_score || 94,
      })
      setRecentOrders([
        {
          id: 'ord-demo-101',
          created_at: new Date().toISOString(),
          total_cost: 14000,
          status: 'Accepted',
          quantity_kg: 500,
          produce_listings: { crop_type: 'Tomato (Grade A)', price: 28 },
          buyers: { full_name: 'Metro Retail Mart', buyer_type: 'Wholesale Chain' },
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  const getStatusConfig = (status) => {
    const configs = {
      Pending: { labelKey: 'status.pending', color: 'text-status-escrow bg-terracotta-tint border-terracotta/25', icon: Clock },
      Accepted: { labelKey: 'status.accepted', color: 'text-canopy bg-canopy-tint border-canopy/20', icon: CheckCircle2 },
      Dispatched: { labelKey: 'status.dispatched', color: 'text-loam bg-oat border-hairline', icon: Truck },
      Completed: { labelKey: 'status.completed', color: 'text-status-verified bg-canopy-tint border-status-verified/20', icon: CheckCircle2 },
      Disputed: { labelKey: 'status.disputed', color: 'text-status-dispute bg-status-dispute-tint border-status-dispute/25', icon: AlertTriangle },
    }
    return configs[status] || { label: status, color: 'text-loam bg-oat border-hairline', icon: Package }
  }

  return (
    <div className="space-y-7 pb-12">
      {hasError && (
        <div className="bg-terracotta-tint border border-terracotta/25 p-4 rounded-xl flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-terracotta mt-0.5 shrink-0" strokeWidth={1.75} />
          <div>
            <p className="text-sm font-semibold text-loam">{t('dashboard.offlineCacheActive')}</p>
            <p className="text-xs text-muted">{t('dashboard.cachedDataNotice')}</p>
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-6">
          <LoadingSkeleton className="h-44" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[1, 2, 3, 4].map((i) => (
              <LoadingSkeleton key={i} className="h-32" />
            ))}
          </div>
          <LoadingSkeleton className="h-80" />
        </div>
      ) : (
        <>
          {/* Editorial Farmer Welcome & KisanVani Console Card */}
          <div className="plane-1 p-6 sm:p-8 bg-surface">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-8 space-y-3">
                <div className="inline-flex items-center gap-2 px-3 py-1 bg-canopy-tint text-canopy rounded-full border border-canopy/15 text-xs font-semibold">
                  <Tractor className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {t('dashboard.verifiedWorkspace')}
                </div>

                <h1 className="text-3xl sm:text-4xl font-display font-semibold text-loam">
                  {t('dashboard.greeting', { name: profile?.full_name || 'Ramesh Gowda' })}
                </h1>

                <p className="text-muted text-sm sm:text-base max-w-xl leading-relaxed">
                  {t('dashboard.introBeforeDistrict')}{' '}
                  <span className="text-canopy font-semibold">
                    {translateDistrict(td, profile?.district || 'Bangalore Urban')}
                  </span>{' '}
                  {t('dashboard.introAfterDistrict')}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <div className="flex items-center gap-2 bg-oat px-3.5 py-1.5 rounded-xl border border-hairline text-xs text-loam">
                    <ShieldCheck className="w-4 h-4 text-status-verified" strokeWidth={1.75} />
                    <span className="text-xs font-semibold text-canopy">{t('dashboard.trustScoreLabel')}: <strong className="num-tabular text-canopy">{formatLocalizedNumber(stats.trustScore, i18n.language)}%</strong></span>
                  </div>
                  <div className="flex items-center gap-2 bg-oat px-3.5 py-1.5 rounded-xl border border-hairline text-xs text-loam">
                    <CheckCircle2 className="w-4 h-4 text-status-verified" strokeWidth={1.75} />
                    <span>{t('dashboard.escrowProtected')}</span>
                  </div>
                  {badgesForProfile({
                    role: 'farmer',
                    is_verified: profile?.is_verified,
                    trust_score: stats.trustScore,
                    completed_orders: profile?.completed_orders,
                  }).map((badge) => (
                    <span key={badge} className="inline-flex items-center gap-1 bg-canopy-tint text-canopy px-3 py-1.5 rounded-xl border border-canopy/20 text-xs font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {tc(`badges.${badge}`)}
                    </span>
                  ))}
                </div>
              </div>

              {/* KisanVani Entry Card */}
              <div className="lg:col-span-4 bg-oat border border-hairline p-5 rounded-2xl space-y-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-xl bg-canopy text-accent-ink flex items-center justify-center shrink-0">
                    <Mic className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <div>
                    <h3 className="font-semibold text-loam text-sm">{t('dashboard.quickActions.voiceListing')}</h3>
                    <p className="text-xs text-muted">{t('dashboard.voiceEntryDesc')}</p>
                  </div>
                </div>
                <Link
                  to="/farmer/kisan-vani"
                  className="btn-canopy w-full py-2.5 text-sm gap-2"
                >
                  <Mic className="w-4 h-4" strokeWidth={1.75} />
                  {t('dashboard.startSpokenListing')}
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </Link>
              </div>
            </div>
          </div>

          {/* APMC Benchmark Strip */}
          <div className="bg-oat border border-hairline px-5 py-3.5 rounded-2xl flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-canopy" strokeWidth={1.75} />
              <span className="text-xs font-semibold uppercase tracking-wider text-loam">
                {t('dashboard.apmcTitle')}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              {MANDI_BENCHMARKS.map((m) => (
                <div key={m.crop} className="flex items-center gap-2 px-3 py-1.5 bg-surface rounded-xl border border-hairline">
                  <span className="font-semibold text-loam">{translateCrop(td, m.crop)}</span>
                  <span className="num-tabular font-bold text-canopy">₹{formatLocalizedNumber(m.apmcPrice, i18n.language)}/{tc('units.kg')}</span>
                  <span className="num-tabular text-status-verified font-semibold text-[11px]">+{formatLocalizedNumber(m.trendPct, i18n.language)}%</span>
                </div>
              ))}
            </div>
          </div>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            <Link to="/farmer/inventory" className="plane-1 plane-interactive p-5 block">
              <div className="flex justify-between items-start">
                <div className="p-2.5 rounded-xl bg-canopy-tint text-canopy">
                  <Package className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <span className="text-xs font-semibold text-status-verified bg-canopy-tint px-2.5 py-0.5 rounded-full">
                  {t('dashboard.live')}
                </span>
              </div>
              <div className="mt-4">
                <p className="text-3xl font-bold text-loam num-tabular">{stats.activeListings}</p>
                <p className="text-xs font-medium text-muted mt-1">{t('dashboard.stats.activeListings')}</p>
              </div>
            </Link>

            <Link to="/farmer/orders" className="plane-1 plane-interactive p-5 block">
              <div className="flex justify-between items-start">
                <div className="p-2.5 rounded-xl bg-terracotta-tint text-terracotta">
                  <Clock className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <span className="text-xs font-semibold text-status-escrow bg-terracotta-tint px-2.5 py-0.5 rounded-full">
                  {t('dashboard.action')}
                </span>
              </div>
              <div className="mt-4">
                <p className="text-3xl font-bold text-loam num-tabular">{stats.pendingOrders}</p>
                <p className="text-xs font-medium text-muted mt-1">{t('dashboard.stats.pendingOrders')}</p>
              </div>
            </Link>

            <Link to="/farmer/wallet" className="plane-1 plane-interactive p-5 block">
              <div className="flex justify-between items-start">
                <div className="p-2.5 rounded-xl bg-canopy-tint text-canopy">
                  <IndianRupee className="w-5 h-5" strokeWidth={1.75} />
                </div>
                <span className="text-xs font-semibold text-canopy bg-canopy-tint px-2.5 py-0.5 rounded-full">
                  {t('dashboard.escrow')}
                </span>
              </div>
              <div className="mt-4">
                <p className="text-3xl font-bold text-loam num-tabular">
                  ₹{formatLocalizedNumber(stats.totalEarnings, i18n.language)}
                </p>
                <p className="text-xs font-medium text-muted mt-1">{t('dashboard.stats.totalEarnings')}</p>
              </div>
            </Link>

            <Link to="/farmer/profile" className="plane-1 plane-interactive p-5 block">
              <div className="flex justify-between items-start">
                <div className="p-2.5 rounded-xl bg-oat text-loam">
                  <Star className="w-5 h-5 text-terracotta" strokeWidth={1.75} />
                </div>
                <span className="text-xs font-semibold text-muted bg-oat px-2.5 py-0.5 rounded-full">
                  {t('dashboard.verified')}
                </span>
              </div>
              <div className="mt-4">
                <p className="text-3xl font-bold text-loam num-tabular">{formatLocalizedNumber(stats.trustScore, i18n.language)}%</p>
                <p className="text-xs font-medium text-muted mt-1">{t('dashboard.stats.trustScore')}</p>
              </div>
            </Link>
          </div>

          {lowStock.length > 0 && (
            <div className="plane-1 p-5 bg-status-escrow/5 border-status-escrow/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-status-escrow shrink-0 mt-0.5" strokeWidth={1.75} />
                <div>
                  <p className="text-sm font-semibold text-loam">{t('dashboard.lowStockTitle', { count: formatLocalizedNumber(lowStock.length, i18n.language) })}</p>
                  <p className="text-xs text-muted num-tabular">
                    {lowStock.map((l) => `${translateCrop(td, l.crop_type)} · ${formatLocalizedNumber(l.qty_avail, i18n.language)} ${tc('units.kg')}`).join('  |  ')}
                  </p>
                </div>
              </div>
              <Link to="/farmer/inventory" className="px-3.5 py-2 rounded-lg border border-status-escrow/30 bg-surface text-xs font-medium text-loam inline-flex items-center gap-1.5 shrink-0">
                {t('dashboard.lowStockAction')}
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
              </Link>
            </div>
          )}

          {(() => {
            const month = new Date().getMonth() + 1
            const season = cropsInSeason(month)
            const monthLabel = new Intl.DateTimeFormat(i18n.language, { month: 'long' }).format(new Date(2024, month - 1, 1))
            return (
              <div className="plane-1 p-5 space-y-3">
                <h2 className="font-display text-base font-semibold text-loam flex items-center gap-2">
                  <CalendarDays className="w-5 h-5 text-canopy" strokeWidth={1.75} />
                  {t('dashboard.seasonPlannerTitle', { month: monthLabel })}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted mb-1.5 flex items-center gap-1.5">
                      <Sprout className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                      {t('dashboard.sowingNow')}
                    </p>
                    <p className="text-loam">{season.sowingNow.length ? season.sowingNow.map((c) => translateCrop(td, c)).join(', ') : t('dashboard.seasonNone')}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted mb-1.5 flex items-center gap-1.5">
                      <Package className="w-3.5 h-3.5 text-terracotta" strokeWidth={1.75} />
                      {t('dashboard.harvestingNow')}
                    </p>
                    <p className="text-loam">{season.harvestingNow.length ? season.harvestingNow.map((c) => translateCrop(td, c)).join(', ') : t('dashboard.seasonNone')}</p>
                  </div>
                </div>
              </div>
            )
          })()}

          {/* Action Center + Active Orders */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-4">
              <h2 className="text-lg font-display font-semibold text-loam flex items-center gap-2">
                <Layers className="w-5 h-5 text-canopy" strokeWidth={1.75} />
                {t('dashboard.farmerActionCenter')}
              </h2>

              <div className="space-y-3">
                <Link
                  to="/farmer/kisan-vani"
                  className="plane-1 plane-interactive p-4 flex items-center justify-between bg-canopy text-accent-ink border-canopy"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-accent-ink/15 rounded-xl flex items-center justify-center">
                      <Mic className="w-5 h-5" strokeWidth={1.75} />
                    </div>
                    <div>
                      <p className="font-semibold text-sm">{t('dashboard.voiceActionTitle')}</p>
                      <p className="text-xs text-accent-ink/80">{t('dashboard.voiceActionDesc')}</p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5" strokeWidth={1.75} />
                </Link>

                <Link
                  to="/farmer/crop-doctor"
                  className="plane-1 plane-interactive p-4 flex items-center justify-between"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-canopy-tint text-canopy rounded-xl flex items-center justify-center">
                      <Stethoscope className="w-5 h-5" strokeWidth={1.75} />
                    </div>
                    <div>
                      <p className="font-semibold text-sm text-loam">{t('dashboard.quickActions.cropDoctor')}</p>
                      <p className="text-xs text-muted">{t('dashboard.cropDoctorShortDesc')}</p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted" strokeWidth={1.75} />
                </Link>

                <Link
                  to="/farmer/create-listing"
                  className="plane-1 plane-interactive p-4 flex items-center justify-between"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 bg-oat text-loam rounded-xl flex items-center justify-center">
                      <Plus className="w-5 h-5" strokeWidth={1.75} />
                    </div>
                    <div>
                      <p className="font-semibold text-sm text-loam">{t('dashboard.createListingManual')}</p>
                      <p className="text-xs text-muted">{t('dashboard.createListingManualDesc')}</p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-muted" strokeWidth={1.75} />
                </Link>

                {forecast && (
                  <div className="plane-1 p-4 space-y-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 bg-canopy-tint text-canopy rounded-xl flex items-center justify-center shrink-0">
                        <TrendingUp className="w-5 h-5" strokeWidth={1.75} />
                      </div>
                      <div>
                        <p className="font-semibold text-sm text-loam">{t('dashboard.forecast.title')}</p>
                        <p className="text-xs font-semibold text-canopy">
                          {translateCrop(td, forecast.crop)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div>
                        <p className="text-2xl font-bold text-loam num-tabular">
                          {formatLocalizedNumber(forecast.expected_yield, i18n.language)}
                          <span className="text-xs font-semibold text-muted ml-1">{forecast.unit}</span>
                        </p>
                        <p className="text-[11px] text-muted mt-0.5">{t('dashboard.forecast.expectedLabel')}</p>
                      </div>
                      {forecast.confidence !== null && (
                        <div>
                          <p className="text-xl font-bold text-canopy num-tabular">
                            {formatLocalizedNumber(forecast.confidence, i18n.language)}%
                          </p>
                          <p className="text-[11px] text-muted mt-0.5">{t('dashboard.forecast.confidenceLabel')}</p>
                        </div>
                      )}
                    </div>
                    {forecast.notes && (
                      <p className="text-xs text-muted leading-relaxed">{t('dashboard.forecast.notesLabel')} {forecast.notes}</p>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7 space-y-4">
              <div className="flex justify-between items-center">
                <h2 className="text-lg font-display font-semibold text-loam flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-canopy" strokeWidth={1.75} />
                  {t('dashboard.recentOrdersTitle')}
                </h2>
                <Link to="/farmer/orders" className="text-xs font-semibold text-canopy hover:underline">
                  {t('dashboard.viewAllOrders')}
                </Link>
              </div>

              <div className="plane-1 p-4 space-y-3">
                {recentOrders.map((order) => {
                  const statusCfg = getStatusConfig(order.status)
                  const StatusIcon = statusCfg.icon
                  const statusLabel = statusCfg.labelKey ? tc(statusCfg.labelKey) : statusCfg.label

                  return (
                    <div
                      key={order.id}
                      className="p-4 bg-canvas border border-hairline rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5">
                          <span className="font-semibold text-loam text-sm">
                            {translateCrop(td, order.produce_listings?.crop_type)}
                          </span>
                          <span className="text-xs text-muted num-tabular">
                            ({formatLocalizedNumber(order.quantity_kg ?? order.qty ?? order.quantity ?? 0, i18n.language)} {tc('units.kg')})
                          </span>
                        </div>
                        <p className="text-xs text-muted">
                          {t('dashboard.buyerLabel')} <strong className="text-loam">{order.buyers?.full_name}</strong>
                          {order.buyers?.buyer_type ? ` (${translateBuyerType(td, order.buyers.buyer_type)})` : ''}
                        </p>
                        <p className="text-xs text-canopy font-semibold num-tabular">
                          {t('dashboard.escrowTotalLabel')} ₹{formatLocalizedNumber(order.total_cost ?? order.total_amt ?? 0, i18n.language)}
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 self-end sm:self-center">
                        <div className={`px-3 py-1 rounded-full border text-xs font-semibold flex items-center gap-1.5 ${statusCfg.color}`}>
                          <StatusIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                          {statusLabel}
                        </div>
                        <Link
                          to="/farmer/dispatch"
                          className="px-3 py-1.5 bg-canopy hover:bg-canopy-hover text-accent-ink rounded-xl text-xs font-semibold transition-colors"
                        >
                          {t('dashboard.dispatchAction')}
                        </Link>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

        </>
      )}
    </div>
  )
}
