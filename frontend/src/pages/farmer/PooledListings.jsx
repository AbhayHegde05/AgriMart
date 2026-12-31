// Farmer Portal — Group Pooling (create pools and track their status)
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui'
import { createPool, fetchMyPools, fetchPoolDetail } from '../../lib/marketApi'
import { normalizePools } from '../../lib/bookingStatus'
import { translateCrop, translateDistrict, formatLocalizedNumber } from '../../lib/i18nData'
import { Users, Plus, Loader2 } from 'lucide-react'

const EMPTY_FORM = {
  crop_type: '',
  quantity: '',
  unit: 'kg',
  target_price: '',
  member_farmer_ids: '',
}

function PooledListings() {
  const { t, i18n } = useTranslation(['farmer', 'common'])
  const { t: td } = useTranslation('data')
  const { profile } = useAuth()
  const toast = useToast()

  const [pools, setPools] = useState([])
  const [loading, setLoading] = useState(true)
  const [expandedId, setExpandedId] = useState(null)
  const [poolDetails, setPoolDetails] = useState({})

  const toggleDetail = async (pool) => {
    const id = String(pool.id)
    if (expandedId === id) {
      setExpandedId(null)
      return
    }
    setExpandedId(id)
    if (!poolDetails[id]) {
      const detail = await fetchPoolDetail(pool.id).catch(() => null)
      if (detail) setPoolDetails(prev => ({ ...prev, [id]: detail }))
    }
  }
  const [form, setForm] = useState(EMPTY_FORM)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    fetchMyPools().then((rows) => {
      if (active) setPools(normalizePools(rows))
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [profile?.farmer_id])

  const setField = (field, value) => setForm((prev) => ({ ...prev, [field]: value }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.crop_type || !form.quantity || !form.target_price) {
      toast.warning(t('pools.formIncomplete'))
      return
    }
    setSubmitting(true)
    try {
      const members = form.member_farmer_ids
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
      const created = await createPool({
        crop_type: form.crop_type,
        quantity: Number(form.quantity),
        unit: form.unit,
        target_price: Number(form.target_price),
        member_farmer_ids: members,
      })
      if (!created) throw new Error('degraded')
      setForm(EMPTY_FORM)
      setPools(normalizePools(await fetchMyPools()))
      toast.success(t('pools.createdToast'))
    } catch {
      toast.error(t('pools.failedToast'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-6 pb-16">
      <div className="border-b border-hairline pb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('pools.eyebrow')}</p>
        <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('pools.title')}</h1>
        <p className="text-sm text-muted mt-1">{t('pools.subtitle')}</p>
      </div>

      <form onSubmit={handleSubmit} className="plane-1 p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-canopy" strokeWidth={1.75} />
          <h2 className="font-display text-lg font-semibold text-loam">{t('pools.createTitle')}</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('pools.crop')}
            </label>
            <input
              type="text"
              required
              value={form.crop_type}
              onChange={(e) => setField('crop_type', e.target.value)}
              placeholder={t('pools.cropPlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                {t('pools.quantity')}
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={form.quantity}
                onChange={(e) => setField('quantity', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam num-tabular focus:outline-none focus:border-canopy"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                {t('pools.unit')}
              </label>
              <select
                value={form.unit}
                onChange={(e) => setField('unit', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
              >
                <option value="kg">kg</option>
                <option value="quintal">quintal</option>
                <option value="tonne">tonne</option>
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('pools.targetPrice')}
            </label>
            <input
              type="number"
              min="0.5"
              step="0.5"
              required
              value={form.target_price}
              onChange={(e) => setField('target_price', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam num-tabular focus:outline-none focus:border-canopy"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('pools.memberIds')}
            </label>
            <input
              type="text"
              value={form.member_farmer_ids}
              onChange={(e) => setField('member_farmer_ids', e.target.value)}
              placeholder={t('pools.memberIdsPlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>
        </div>

        <div className="pt-3 border-t border-hairline flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="btn-canopy text-sm inline-flex items-center gap-2 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                <span>{t('pools.submitting')}</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                <span>{t('pools.submit')}</span>
              </>
            )}
          </button>
        </div>
      </form>

      <div className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-loam">{t('pools.mineTitle')}</h2>
        {loading ? (
          <div className="plane-1 p-10 text-center text-sm text-muted">{t('pools.loading')}</div>
        ) : pools.length === 0 ? (
          <div className="plane-1 p-10 text-center space-y-2">
            <Users className="w-9 h-9 text-muted/60 mx-auto" strokeWidth={1.5} />
            <h3 className="font-display text-lg font-semibold text-loam">{t('pools.emptyTitle')}</h3>
            <p className="text-sm text-muted">{t('pools.emptyDesc')}</p>
          </div>
        ) : (
          pools.map((pool) => (
            <div key={pool.id} className="plane-1 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <StatusBadge status={pool.status} />
                  <span className="text-xs text-muted">
                    {t('pools.members', { count: formatLocalizedNumber(pool.member_count, i18n.language) })}
                  </span>
                </div>
                <h3 className="font-display text-lg font-semibold text-loam">
                  {translateCrop(td, pool.crop_type) || t('common:defaults.produce')}
                </h3>
                <p className="text-xs text-muted num-tabular">
                  {formatLocalizedNumber(pool.quantity, i18n.language)} {pool.unit} × ₹
                  {formatLocalizedNumber(pool.target_price, i18n.language)} / {pool.unit}
                </p>
                <button
                  type="button"
                  onClick={() => toggleDetail(pool)}
                  className="text-xs font-semibold text-canopy hover:underline"
                >
                  {expandedId === String(pool.id) ? t('pools.hideDetails') : t('pools.viewDetails')}
                </button>
                {expandedId === String(pool.id) && poolDetails[String(pool.id)] && (
                  <div className="pt-2 space-y-1.5 text-xs num-tabular">
                    <p className="text-muted">
                      {t('pools.committedTotal', {
                        qty: formatLocalizedNumber(poolDetails[String(pool.id)].total_committed_quantity || 0, i18n.language),
                        unit: pool.unit,
                      })}
                    </p>
                    {(poolDetails[String(pool.id)].members || []).map((m) => (
                      <p key={m.farmer_id} className="text-loam">
                        {m.full_name || m.farmer_id}
                        {m.district ? ` (${translateDistrict(td, m.district)})` : ''}
                        {' · '}{formatLocalizedNumber(m.committed_quantity || 0, i18n.language)} {pool.unit}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  )
}

export default PooledListings
