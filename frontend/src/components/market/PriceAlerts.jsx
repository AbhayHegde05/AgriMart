// Buyer/farmer price alerts: save a target price per crop+district and
// get notified when the district median drops to it (backend checks via
// POST /market/price-alerts/check; in-app notification on crossing).
import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { BellRing, Bell, Trash2, Loader2, RefreshCw } from 'lucide-react'
import { useToast } from '../ui/Toast'
import {
  createPriceAlert, fetchMyPriceAlerts, deletePriceAlert, checkPriceAlerts, fetchPriceInsights,
} from '../../lib/marketApi'
import { translateCrop, translateDistrict, formatLocalizedNumber } from '../../lib/i18nData'

export default function PriceAlerts({ cropType = '', district = '' }) {
  const { t, i18n } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const toast = useToast()
  const [alerts, setAlerts] = useState([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(false)
  const [target, setTarget] = useState('')

  const fmt = (v) => formatLocalizedNumber(v, i18n.language)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      setAlerts(await fetchMyPriceAlerts())
    } catch {
      setAlerts([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  // Suggest a target 10% below the current median for the active filters.
  useEffect(() => {
    if (!cropType || target) return undefined
    let active = true
    fetchPriceInsights(cropType, district || undefined).then((raw) => {
      const median = Number(raw?.median_price)
      if (active && Number.isFinite(median) && median > 0) {
        setTarget(String(Math.round(median * 0.9 * 100) / 100))
      }
    })
    return () => { active = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cropType, district])

  const handleCreate = async () => {
    const price = Number(target)
    if (!cropType || !(price > 0)) {
      toast.error(t('priceAlerts.formIncomplete'))
      return
    }
    setBusy(true)
    try {
      const created = await createPriceAlert({
        crop_type: cropType,
        district: district || null,
        target_price: price,
      })
      if (!created) throw new Error('unavailable')
      toast.success(t('priceAlerts.createdToast', { crop: translateCrop(td, cropType), price: fmt(price) }))
      await load()
    } catch {
      toast.error(t('priceAlerts.failedToast'))
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (id) => {
    const result = await deletePriceAlert(id)
    if (result?.deleted) {
      setAlerts(prev => prev.filter(a => String(a.id) !== String(id)))
    } else {
      toast.error(t('priceAlerts.failedToast'))
    }
  }

  const handleCheck = async () => {
    setChecking(true)
    try {
      const result = await checkPriceAlerts()
      const triggered = Array.isArray(result?.triggered) ? result.triggered.length : 0
      toast.success(t('priceAlerts.checkedToast', { count: fmt(triggered) }))
      await load()
    } catch {
      toast.error(t('priceAlerts.failedToast'))
    } finally {
      setChecking(false)
    }
  }

  const activeAlerts = alerts.filter(a => a.is_active !== false)

  return (
    <div className="plane-1 p-5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-base font-semibold text-loam flex items-center gap-2">
          <BellRing className="w-4 h-4 text-canopy" strokeWidth={1.75} />
          {t('priceAlerts.title')}
        </h3>
        <button
          type="button"
          onClick={handleCheck}
          disabled={checking || activeAlerts.length === 0}
          className="px-3 py-1.5 rounded-lg border border-hairline bg-surface hover:bg-oat text-xs font-medium text-loam inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {checking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
          {t('priceAlerts.checkNow')}
        </button>
      </div>
      <p className="text-xs text-muted">{t('priceAlerts.subtitle')}</p>

      <div className="flex flex-wrap items-end gap-2">
        <div className="flex-1 min-w-40">
          <label className="block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1">
            {t('priceAlerts.targetLabel')}
          </label>
          <input
            type="number"
            step="0.1"
            min="0.1"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            placeholder={t('priceAlerts.targetPlaceholder')}
            className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-sm num-tabular text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
          />
        </div>
        <button
          type="button"
          onClick={handleCreate}
          disabled={busy || !cropType}
          className="btn-canopy text-xs px-4 py-2 inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bell className="w-3.5 h-3.5" />}
          {t('priceAlerts.create')}
        </button>
      </div>
      {!cropType && <p className="text-[11px] text-muted">{t('priceAlerts.pickCropHint')}</p>}

      {loading ? (
        <p className="text-xs text-muted">{t('priceAlerts.loading')}</p>
      ) : activeAlerts.length === 0 ? (
        <p className="text-xs text-muted">{t('priceAlerts.empty')}</p>
      ) : (
        <ul className="divide-y divide-hairline">
          {activeAlerts.map((alert) => (
            <li key={alert.id} className="py-2 flex items-center justify-between gap-2 text-sm">
              <span className="min-w-0">
                <span className="font-medium text-loam">{translateCrop(td, alert.crop_type)}</span>
                {alert.district && (
                  <span className="text-muted text-xs"> · {translateDistrict(td, alert.district)}</span>
                )}
                <span className="block text-[11px] text-muted num-tabular">
                  ≤ ₹{fmt(alert.target_price)}/kg
                  {alert.triggered_at ? ` · ${t('priceAlerts.triggered')}` : ''}
                </span>
              </span>
              <button
                type="button"
                onClick={() => handleDelete(alert.id)}
                aria-label={t('priceAlerts.delete')}
                className="p-1.5 rounded-lg text-status-dispute hover:bg-status-dispute/10 shrink-0"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
