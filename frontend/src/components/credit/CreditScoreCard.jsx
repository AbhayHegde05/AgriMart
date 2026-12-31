// Internal credit score summary. Fetches the live backend score and renders
// nothing when the API is unreachable (profiles stay fully usable offline).
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, RefreshCw, ShieldCheck } from 'lucide-react'
import { Badge } from '../ui/Badge'
import { fetchMyCreditScore, recomputeMyCreditScore } from '../../lib/creditApi'
import { gradeBadgeVariant, isThinFile } from '../../lib/credit'
import { formatLocalizedNumber } from '../../lib/i18nData'

export default function CreditScoreCard() {
  const { t, i18n } = useTranslation('common')
  const [score, setScore] = useState(null)
  const [loading, setLoading] = useState(true)
  const [recomputing, setRecomputing] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setScore(await fetchMyCreditScore())
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  const handleRecompute = async () => {
    setRecomputing(true)
    try {
      const fresh = await recomputeMyCreditScore()
      if (fresh) setScore(fresh)
    } finally {
      setRecomputing(false)
    }
  }

  if (loading || !score) return null

  return (
    <div className="plane-1 p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-semibold text-loam flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-canopy" strokeWidth={1.75} />
          {t('credit.title')}
        </h3>
        <button
          type="button"
          onClick={handleRecompute}
          disabled={recomputing}
          className="text-xs font-semibold text-canopy hover:underline inline-flex items-center gap-1 disabled:opacity-60"
        >
          {recomputing ? <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} /> : <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />}
          {t('credit.recompute')}
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <p className="font-display text-4xl font-semibold text-loam num-tabular">
          {formatLocalizedNumber(score.score, i18n.language)}
        </p>
        <Badge variant={gradeBadgeVariant(score.grade)} size="md">
          {t(`credit.grades.${score.grade}`, { defaultValue: score.grade })}
        </Badge>
        {!isThinFile(score) && (
          <p className="text-sm text-muted num-tabular">
            {t('credit.limitLabel')}: ₹{formatLocalizedNumber(score.credit_limit_inr, i18n.language)}
          </p>
        )}
      </div>

      {isThinFile(score) && <p className="text-xs text-muted">{t('credit.thinFile')}</p>}

      {score.reason_codes.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('credit.factorsTitle')}</p>
          <ul className="flex flex-wrap gap-1.5">
            {score.reason_codes.map((code) => (
              <li key={code}>
                <Badge variant="outline" size="sm">{t(`credit.reasons.${code}`, { defaultValue: code })}</Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
