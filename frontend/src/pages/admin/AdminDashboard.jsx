// Admin Portal — Dashboard landing: platform overview, quick navigation, recent activity
// Data comes from the FastAPI admin router (GET /admin/overview + /admin/activity).
import { useState, useEffect, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { fetchAdminOverview, fetchAdminActivity, fetchAdminUsers } from '../../lib/adminApi'
import { dispatchNotification } from '../../lib/marketApi'
import { useToast } from '../../components/ui/Toast'
import { formatLocalizedNumber, formatLocalizedDate } from '../../lib/i18nData'
import {
  Users, ShoppingBag, IndianRupee, ShieldCheck, AlertTriangle, Shield,
  BarChart2, LineChart, UserCheck, Scale, Store, Search, RefreshCw,
  UserPlus, ArrowRight, Clock3
} from 'lucide-react'

function AdminDashboard() {
  const { t, i18n } = useTranslation(['admin', 'common'])
  const toast = useToast()
  const [announceTitle, setAnnounceTitle] = useState('')
  const [announceBody, setAnnounceBody] = useState('')
  const [announceSending, setAnnounceSending] = useState(false)
  const [overview, setOverview] = useState(null)
  const [activity, setActivity] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  // Sequence guard: StrictMode double-mounts effects in dev, and a slow
  // stale request must never overwrite a newer successful load.
  const loadSeq = useRef(0)

  const loadDashboard = useCallback(async () => {
    const seq = ++loadSeq.current
    setLoading(true)
    setFailed(false)
    try {
      const [overviewData, activityData] = await Promise.all([
        fetchAdminOverview(),
        fetchAdminActivity(8).catch(() => []),
      ])
      if (seq !== loadSeq.current) return
      setOverview(overviewData)
      setActivity(Array.isArray(activityData) ? activityData : [])
    } catch {
      if (seq !== loadSeq.current) return
      setFailed(true)
      setOverview(null)
    } finally {
      if (seq === loadSeq.current) setLoading(false)
    }
  }, [])

  useEffect(() => { loadDashboard() }, [loadDashboard])

  const handleSendAnnouncement = async () => {
    const title = announceTitle.trim()
    if (!title || announceSending) return
    setAnnounceSending(true)
    try {
      const users = await fetchAdminUsers()
      let sent = 0
      for (const user of users || []) {
        if (!user?.id) continue
        const result = await dispatchNotification({
          recipient_id: user.id,
          title,
          body: announceBody.trim() || null,
        })
        if (result) sent++
      }
      if (sent > 0) {
        toast.success(t('dashboard.announceSent', { count: formatLocalizedNumber(sent, i18n.language) }))
        setAnnounceTitle('')
        setAnnounceBody('')
      } else {
        toast.error(t('dashboard.announceFailed'))
      }
    } catch {
      toast.error(t('dashboard.announceFailed'))
    } finally {
      setAnnounceSending(false)
    }
  }

  const num = (value) => formatLocalizedNumber(value || 0, i18n.language)
  const money = (value) => `₹${num(value)}`

  const overviewCards = overview ? [
    { label: t('dashboard.cards.totalUsers'), value: num(overview.total_users), sub: t('dashboard.cards.totalUsersSub'), icon: Users, tone: 'text-canopy', href: '/admin/metrics' },
    { label: t('dashboard.cards.totalListings'), value: num(overview.listings?.total), sub: t('dashboard.cards.totalListingsSub'), icon: ShoppingBag, tone: 'text-canopy', href: '/admin/metrics' },
    { label: t('dashboard.cards.pendingVerifications'), value: num(overview.kyc_pending), sub: t('dashboard.cards.pendingVerificationsSub'), icon: UserCheck, tone: 'text-terracotta', href: '/admin/verification' },
    { label: t('dashboard.cards.activeDisputes'), value: num(overview.open_disputes), sub: t('dashboard.cards.activeDisputesSub'), icon: Scale, tone: 'text-status-dispute', href: '/admin/disputes' },
    { label: t('dashboard.cards.escrowLocked'), value: money(overview.escrow_locked), sub: t('dashboard.cards.escrowLockedSub'), icon: Shield, tone: 'text-terracotta', href: '/admin/escrow' },
    { label: t('dashboard.cards.flaggedAccounts'), value: num(overview.unverified_accounts), sub: t('dashboard.cards.flaggedAccountsSub'), icon: AlertTriangle, tone: 'text-status-escrow', href: '/admin/fraud' }
  ] : []

  const sections = [
    { href: '/admin/metrics', icon: BarChart2, titleKey: 'dashboard.sections.metrics.title', descKey: 'dashboard.sections.metrics.desc', badge: overview ? `${num(overview.orders?.total)} ${t('dashboard.badges.orders')}` : null },
    { href: '/admin/analytics', icon: LineChart, titleKey: 'dashboard.sections.analytics.title', descKey: 'dashboard.sections.analytics.desc', badge: overview ? money(overview.orders?.gmv) : null },
    { href: '/admin/verification', icon: UserCheck, titleKey: 'dashboard.sections.verification.title', descKey: 'dashboard.sections.verification.desc', badge: overview && overview.kyc_pending > 0 ? `${num(overview.kyc_pending)} ${t('dashboard.badges.pending')}` : null },
    { href: '/admin/escrow', icon: ShieldCheck, titleKey: 'dashboard.sections.escrow.title', descKey: 'dashboard.sections.escrow.desc', badge: overview ? money(overview.escrow_locked) : null },
    { href: '/admin/disputes', icon: Scale, titleKey: 'dashboard.sections.disputes.title', descKey: 'dashboard.sections.disputes.desc', badge: overview && overview.open_disputes > 0 ? `${num(overview.open_disputes)} ${t('dashboard.badges.open')}` : null },
    { href: '/admin/kiosks', icon: Store, titleKey: 'dashboard.sections.kiosks.title', descKey: 'dashboard.sections.kiosks.desc' },
    { href: '/admin/fraud', icon: Search, titleKey: 'dashboard.sections.fraud.title', descKey: 'dashboard.sections.fraud.desc', badge: overview && overview.unverified_accounts > 0 ? `${num(overview.unverified_accounts)} ${t('dashboard.badges.flagged')}` : null }
  ]

  const activityIcon = (kind) =>
    kind === 'order' ? ShoppingBag : kind === 'dispute' ? AlertTriangle : UserPlus

  const activityText = (item) => {
    if (item.kind === 'order') {
      return t('dashboard.activity.order', { id: item.id, status: item.status, amount: num(item.amount) })
    }
    if (item.kind === 'dispute') {
      return t('dashboard.activity.dispute', { id: item.id, orderId: item.order_id })
    }
    return t('dashboard.activity.newUser', {
      role: t(`common:profile.${item.role}`, { defaultValue: item.role }),
      email: item.email || t('dashboard.activity.unknownAccount')
    })
  }

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('dashboard.eyebrow')}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('dashboard.title')}</h1>
          <p className="text-sm text-muted mt-1">{t('dashboard.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="px-3.5 py-2 rounded-lg border border-hairline bg-surface hover:bg-oat text-xs font-medium text-loam inline-flex items-center gap-1.5 transition-colors shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          {t('common:actions.refresh')}
        </button>
      </div>

      {failed && (
        <div role="alert" className="plane-1 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-status-dispute/5 border-status-dispute/20">
          <p className="text-sm text-status-dispute">{t('dashboard.loadError')}</p>
          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="px-3.5 py-2 rounded-lg border border-status-dispute/30 bg-surface hover:bg-oat text-xs font-medium text-status-dispute inline-flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            {t('common:actions.refresh')}
          </button>
        </div>
      )}

      {/* Overview cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {overviewCards.map((card) => {
          const Icon = card.icon
          return (
            <Link key={card.label} to={card.href} className="plane-1 p-5 space-y-2.5 block hover:bg-oat/60 transition-colors">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-muted">{card.label}</span>
                <div className="w-8 h-8 rounded-lg bg-oat flex items-center justify-center">
                  <Icon className={`w-4 h-4 ${card.tone}`} strokeWidth={1.75} />
                </div>
              </div>
              <p className="font-mono text-2xl font-bold text-loam num-tabular">{card.value}</p>
              <p className="text-xs text-muted">{card.sub}</p>
            </Link>
          )
        })}
      </div>

      {/* Broadcast announcement to all farmers and buyers */}
      <div className="plane-1 p-5 space-y-3">
        <h2 className="font-display text-base font-semibold text-loam">{t('dashboard.announceTitle')}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_2fr_auto] gap-2">
          <input
            type="text"
            value={announceTitle}
            onChange={(e) => setAnnounceTitle(e.target.value)}
            placeholder={t('dashboard.announceSubject')}
            className="px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
          />
          <input
            type="text"
            value={announceBody}
            onChange={(e) => setAnnounceBody(e.target.value)}
            placeholder={t('dashboard.announceMessage')}
            className="px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
          />
          <button
            type="button"
            onClick={handleSendAnnouncement}
            disabled={announceSending || !announceTitle.trim()}
            className="btn-canopy text-xs px-4 py-2 disabled:opacity-50"
          >
            {announceSending ? t('dashboard.announceSending') : t('dashboard.announceSend')}
          </button>
        </div>
        <p className="text-[11px] text-muted">{t('dashboard.announceHint')}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Quick navigation */}
        <div className="lg:col-span-2 space-y-4">
          <h2 className="font-display text-xl font-semibold text-loam">{t('dashboard.sectionsTitle')}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {sections.map((section) => {
              const Icon = section.icon
              return (
                <Link key={section.href} to={section.href} className="plane-1 p-5 flex items-start gap-3.5 hover:bg-oat/60 transition-colors">
                  <div className="w-10 h-10 rounded-xl bg-canopy-tint flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 text-canopy" strokeWidth={1.75} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-loam flex items-center gap-1.5">
                      {t(section.titleKey)}
                      <ArrowRight className="w-3.5 h-3.5 text-muted shrink-0" strokeWidth={1.75} />
                    </p>
                    <p className="text-xs text-muted mt-0.5">{t(section.descKey)}</p>
                    {section.badge && (
                      <span className="inline-block mt-2 px-2 py-0.5 rounded-md bg-oat border border-hairline text-[11px] font-mono font-semibold text-canopy num-tabular">
                        {section.badge}
                      </span>
                    )}
                  </div>
                </Link>
              )
            })}
          </div>
        </div>

        {/* Recent activity */}
        <div className="plane-1 p-6 space-y-4 self-start">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold text-loam">{t('dashboard.activityTitle')}</h2>
            <Clock3 className="w-5 h-5 text-canopy" strokeWidth={1.75} />
          </div>
          {loading ? (
            <p className="text-sm text-muted">{t('dashboard.loading')}</p>
          ) : activity.length === 0 ? (
            <p className="text-sm text-muted">{t('dashboard.activityEmpty')}</p>
          ) : (
            <ul className="space-y-4">
              {activity.map((item, idx) => {
                const Icon = activityIcon(item.kind)
                return (
                  <li key={`${item.kind}-${idx}`} className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-oat flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4 text-canopy" strokeWidth={1.75} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-loam leading-snug">{activityText(item)}</p>
                      <p className="text-[11px] text-muted num-tabular">{formatLocalizedDate(item.at, i18n.language)}</p>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          {overview && (
            <div className="pt-3 border-t border-hairline flex items-center gap-2 text-xs text-muted">
              <IndianRupee className="w-3.5 h-3.5 text-terracotta shrink-0" strokeWidth={1.75} />
              <span>{t('dashboard.escrowLockedNote', { amount: num(overview.escrow_locked) })}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default AdminDashboard
