// Admin Portal — Fraud Risk Scoring & Anomaly Review Desk
// Queue comes from GET /admin/fraud-queue; re-scoring calls the FastAPI
// fraud engine (POST /fraud/score-account, admin-only).
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/ui/Toast'
import { Badge } from '../../components/ui'
import { translateDistrict, formatLocalizedNumber } from '../../lib/i18nData'
import { fetchFraudQueue, fetchRiskLevels, scoreFraudAccount } from '../../lib/adminApi'
import {
  ShieldAlert, Search, RefreshCw, ShieldCheck, AlertTriangle, Activity
} from 'lucide-react'

const RISK_BADGE_MAP = {
  MINIMAL: 'verified',
  LOW: 'info',
  MEDIUM: 'escrow',
  HIGH: 'dispute'
}

function FraudDetection() {
  const { t, i18n } = useTranslation(['admin', 'common'])
  const { t: td } = useTranslation('data')
  const toast = useToast()
  const [accounts, setAccounts] = useState([])
  const [loading, setLoading] = useState(true)
  const [scoringId, setScoringId] = useState(null)
  const [riskFilter, setRiskFilter] = useState('ALL')
  const [search, setSearch] = useState('')
  const [engineOnline, setEngineOnline] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    loadFraudQueue()
  }, [])

  const loadFraudQueue = async () => {
    setLoading(true)
    setFailed(false)
    try {
      const healthRes = await fetchRiskLevels().catch(() => null)
      setEngineOnline(Boolean(healthRes?.levels))

      const rows = await fetchFraudQueue()
      setAccounts(Array.isArray(rows) ? rows : [])
    } catch {
      setAccounts([])
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  const getRiskLabel = (level) =>
    t(`fraud.riskLevels.${String(level || '').toLowerCase()}`, { defaultValue: level })

  const runAccountScore = async (acc) => {
    setScoringId(acc.id)
    try {
      const scored = await scoreFraudAccount({
        user_id: acc.id,
        role: acc.role,
        district: acc.district,
        trust_score: acc.trust_score ?? 50,
      })
      setAccounts(prev =>
        prev.map(item =>
          item.id === acc.id
            ? {
                ...item,
                risk_level: scored.risk_level || item.risk_level,
                risk_score: scored.score ?? scored.risk_score ?? item.risk_score,
                reason_codes: scored.reason_codes || item.reason_codes
              }
            : item
        )
      )
      toast.success(t('fraud.rescoreToast', {
        name: acc.name,
        level: getRiskLabel(scored.risk_level || acc.risk_level)
      }))
    } catch {
      toast.error(t('fraud.scoreFailed'))
    } finally {
      setScoringId(null)
    }
  }

  const filtered = accounts.filter(a => {
    if (riskFilter !== 'ALL' && a.risk_level !== riskFilter) return false
    if (search.trim()) {
      const q = search.toLowerCase()
      return (
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        a.district.toLowerCase().includes(q)
      )
    }
    return true
  })

  return (
    <div className="space-y-6 pb-16">
      <div className="border-b border-hairline pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('fraud.eyebrow')}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('fraud.title')}</h1>
          <p className="text-sm text-muted mt-1">
            {t('fraud.subtitle')}
          </p>
        </div>

        <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium ${
          engineOnline
            ? 'bg-canopy-tint border-canopy/20 text-canopy'
            : 'bg-oat border-hairline text-muted'
        }`}>
          <Activity className="w-3.5 h-3.5" strokeWidth={1.75} />
          {engineOnline ? t('fraud.engineConnected') : t('fraud.localSnapshot')}
        </span>
      </div>

      {/* Filters */}
      <div className="plane-1 p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex items-center gap-2 flex-wrap">
          {['ALL', 'HIGH', 'MEDIUM', 'LOW', 'MINIMAL'].map(level => (
            <button
              key={level}
              type="button"
              onClick={() => setRiskFilter(level)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                riskFilter === level ? 'bg-canopy text-accent-ink' : 'bg-oat text-muted hover:text-loam'
              }`}
            >
              {getRiskLabel(level)}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 text-muted absolute left-3 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('fraud.searchPlaceholder')}
            className="w-full pl-9 pr-3 py-2 rounded-lg bg-canvas border border-hairline text-xs text-loam focus:outline-none focus:border-canopy"
          />
        </div>
      </div>

      {failed && (
        <div role="alert" className="plane-1 p-5 bg-status-dispute/5 border-status-dispute/20 flex items-center justify-between gap-3">
          <p className="text-sm text-status-dispute">{t('fraud.loadError')}</p>
          <button type="button" onClick={loadFraudQueue} className="px-3 py-1.5 rounded-lg border border-status-dispute/30 bg-surface text-xs font-medium text-status-dispute shrink-0">
            {t('common:actions.refresh')}
          </button>
        </div>
      )}

      {/* Account Risk Cards */}
      {loading ? (
        <div className="plane-1 p-10 text-center text-sm text-muted">{t('fraud.loading')}</div>
      ) : (
        <div className="space-y-4">
          {filtered.map(acc => (
            <div key={acc.id} className="plane-1 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <Badge variant={RISK_BADGE_MAP[acc.risk_level] || 'default'}>
                    {t('fraud.riskBadge', { level: getRiskLabel(acc.risk_level) })}
                  </Badge>
                  <span className="font-mono text-xs font-semibold text-loam num-tabular">
                    {t('fraud.scoreLabel', { score: formatLocalizedNumber(acc.risk_score, i18n.language) })}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded bg-oat text-muted capitalize">
                    {t(`common:profile.${acc.role}`, { defaultValue: acc.role })}
                  </span>
                </div>

                <h3 className="font-display text-lg font-semibold text-loam">
                  {acc.name} <span className="text-xs font-sans font-normal text-muted">({translateDistrict(td, acc.district)})</span>
                </h3>
                <p className="text-xs text-muted">{acc.email}</p>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {acc.reason_codes.map(code => (
                    <span
                      key={code}
                      title={code}
                      className="text-[11px] px-2 py-0.5 rounded bg-oat border border-hairline text-loam"
                    >
                      {t(`fraud.reasonCodes.${code}`, { defaultValue: code })}
                    </span>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => runAccountScore(acc)}
                disabled={scoringId === acc.id}
                className="px-4 py-2 rounded-lg border border-hairline bg-surface hover:bg-oat text-xs font-medium text-loam inline-flex items-center gap-1.5 shrink-0 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scoringId === acc.id ? 'animate-spin text-canopy' : ''}`} strokeWidth={1.75} />
                {t('fraud.rescore')}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Legend */}
      <div className="plane-1 p-5 bg-oat grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-status-verified shrink-0 mt-0.5" strokeWidth={1.75} />
          <div>
            <p className="font-semibold text-loam">{t('fraud.legend.lowTitle')}</p>
            <p className="text-muted mt-0.5">{t('fraud.legend.lowDesc')}</p>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-status-escrow shrink-0 mt-0.5" strokeWidth={1.75} />
          <div>
            <p className="font-semibold text-loam">{t('fraud.legend.mediumTitle')}</p>
            <p className="text-muted mt-0.5">{t('fraud.legend.mediumDesc')}</p>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-status-dispute shrink-0 mt-0.5" strokeWidth={1.75} />
          <div>
            <p className="font-semibold text-loam">{t('fraud.legend.highTitle')}</p>
            <p className="text-muted mt-0.5">{t('fraud.legend.highDesc')}</p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default FraudDetection
