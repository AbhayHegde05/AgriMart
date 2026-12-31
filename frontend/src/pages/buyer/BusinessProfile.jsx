// Buyer Portal — Business Profile & Procurement Account Settings
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { Building2, ShieldCheck, Save, CheckCircle2, MapPin } from 'lucide-react'
import CreditScoreCard from '../../components/credit/CreditScoreCard'
import { badgesForProfile } from '../../lib/trustBadges'

const BUYER_TYPES = ['Consumer', 'Retailer', 'Wholesaler']

function BusinessProfile() {
  const { t } = useTranslation(['buyer', 'common'])
  const { user, profile, updateProfile } = useAuth()
  const toast = useToast()

  const [formData, setFormData] = useState({
    full_name: '',
    buyer_type: 'Wholesaler',
    biz_name: '',
    gstin: '',
    address: ''
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (profile) {
      setFormData({
        full_name: profile.full_name || '',
        buyer_type: profile.buyer_type || 'Wholesaler',
        biz_name: profile.biz_name || '',
        gstin: profile.gstin || '',
        address: profile.address || ''
      })
    }
  }, [profile])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await updateProfile(formData)
      toast.success(t('profile.updateSuccess'))
    } catch {
      toast.error(t('profile.updateError'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6 pb-16">
      <div className="border-b border-hairline pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('profile.eyebrow')}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('profile.title')}</h1>
          <p className="text-sm text-muted mt-1">
            {t('profile.subtitle')}
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-canopy-tint text-canopy border border-canopy/20 text-xs font-semibold">
          {profile?.is_verified ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-status-verified" strokeWidth={1.75} />
              {t('common:defaults.verifiedBuyer')}
            </>
          ) : (
            <>
              <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
              {t('profile.standardAccount')}
            </>
          )}
        </span>
      </div>

      {badgesForProfile({
        role: 'buyer',
        is_verified: profile?.is_verified,
        completed_orders: profile?.completed_orders,
      }).length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {badgesForProfile({
            role: 'buyer',
            is_verified: profile?.is_verified,
            completed_orders: profile?.completed_orders,
          }).map((badge) => (
            <span key={badge} className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-canopy-tint text-canopy border border-canopy/20 text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
              {t(`common:badges.${badge}`)}
            </span>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="plane-1 p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('profile.contactName')}
            </label>
            <input
              type="text"
              required
              value={formData.full_name}
              onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
              placeholder={t('profile.fullNamePlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('profile.buyerClassification')}
            </label>
            <select
              value={formData.buyer_type}
              onChange={(e) => setFormData({ ...formData, buyer_type: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            >
              {BUYER_TYPES.map((type) => (
                <option key={type} value={type}>{t(`profile.buyerTypes.${type.toLowerCase()}`)}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              <span className="inline-flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                {t('profile.businessName')}
              </span>
            </label>
            <input
              type="text"
              value={formData.biz_name}
              onChange={(e) => setFormData({ ...formData, biz_name: e.target.value })}
              placeholder={t('profile.businessNamePlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('profile.gstin')}
            </label>
            <input
              type="text"
              value={formData.gstin}
              onChange={(e) => setFormData({ ...formData, gstin: e.target.value.toUpperCase() })}
              placeholder="29ABCDE1234F1Z5"
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline font-mono text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
              {t('profile.address')}
            </span>
          </label>
          <textarea
            rows={3}
            value={formData.address}
            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
            placeholder={t('profile.addressPlaceholder')}
            className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
          />
        </div>

        <div className="pt-3 border-t border-hairline flex items-center justify-between">
          <span className="text-xs text-muted">
            {t('profile.signedInAs')} <span className="font-mono text-loam">{user?.email || 'buyer@agrimart.in'}</span>
          </span>
          <button
            type="submit"
            disabled={saving}
            className="btn-canopy text-sm inline-flex items-center gap-2 disabled:opacity-60"
          >
            <Save className="w-4 h-4" strokeWidth={1.75} />
            <span>{saving ? t('common:common.saving') : t('profile.saveButton')}</span>
          </button>
        </div>
      </form>

      <CreditScoreCard />
    </div>
  )
}

export default BusinessProfile
