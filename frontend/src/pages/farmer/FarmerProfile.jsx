// FarmerProfile - Editorial Farmer Profile & KYC
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { Loader2, User, Award, FileText, Camera, CheckCircle2, AlertCircle, Save, ShieldCheck } from 'lucide-react'
import { Badge } from '../../components/ui/Badge'
import { translateDistrict, formatLocalizedNumber } from '../../lib/i18nData'
import { submitKycDocument, fetchKycStatus } from '../../lib/marketApi'
import FarmLocation from '../../components/farmer/FarmLocation'
import CreditScoreCard from '../../components/credit/CreditScoreCard'
import { samePoint } from '../../lib/farmLocation'

export default function FarmerProfile() {
  const { t, i18n } = useTranslation('farmer')
  const { t: tc } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const { profile, updateProfile } = useAuth()
  const [location, setLocation] = useState(profile?.farm_location ?? null)
  const [mapPending, setMapPending] = useState(false)
  const [formData, setFormData] = useState({
    full_name: '',
    district: '',
    land_size: '',
  })
  const [uploading, setUploading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState({ type: '', text: '' })
  const [kycForm, setKycForm] = useState({ document_type: '', reference: '' })
  const [kycSubmitting, setKycSubmitting] = useState(false)
  const [kycStatus, setKycStatus] = useState(null)

  const DISTRICTS = [
    'Bangalore Urban', 'Bangalore Rural', 'Mysore', 'Hubli', 'Dharwad',
    'Mangalore', 'Belgaum', 'Gulbarga', 'Bidar', 'Raichur', 'Koppal',
    'Bellary', 'Chitradurga', 'Davangere', 'Shimoga', 'Tumkur', 'Kolar'
  ]

  useEffect(() => {
    if (profile) {
      setLocation(profile.farm_location ?? null)
      setFormData({
        full_name: profile.full_name || '',
        district: profile.district || '',
        land_size: profile.land_size || '',
      })
    }
  }, [profile])

  // Marketplace KYC status from the backend; failures degrade silently and the
  // section keeps showing only the submission form.
  useEffect(() => {
    let active = true
    fetchKycStatus().then((raw) => {
      if (!active || !raw || typeof raw !== 'object') return
      const status = String(raw.status ?? raw.kyc_status ?? '').trim().toLowerCase()
      if (!status) return
      setKycStatus({
        status,
        document_type: String(raw.document_type ?? ''),
        reference: String(raw.reference ?? ''),
      })
    }).catch(() => {})
    return () => { active = false }
  }, [profile?.farmer_id])

  const handleKycSubmit = async () => {
    if (!kycForm.document_type.trim() || !kycForm.reference.trim()) {
      setMessage({ type: 'error', text: t('profile.kyc.formIncomplete') })
      return
    }
    setKycSubmitting(true)
    try {
      const created = await submitKycDocument({
        document_type: kycForm.document_type.trim(),
        reference: kycForm.reference.trim(),
      })
      if (!created) throw new Error('degraded')
      const raw = await fetchKycStatus()
      const status = String(raw?.status ?? raw?.kyc_status ?? 'submitted').toLowerCase()
      setKycStatus({
        status,
        document_type: String(raw?.document_type ?? kycForm.document_type.trim()),
        reference: String(raw?.reference ?? kycForm.reference.trim()),
      })
      setMessage({ type: 'success', text: t('profile.kyc.submittedToast') })
    } catch {
      setMessage({ type: 'error', text: t('profile.kyc.failedToast') })
    } finally {
      setKycSubmitting(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    setMessage({ type: '', text: '' })
    try {
      const changed = !samePoint(location, profile?.farm_location)
      const { error } = await updateProfile(changed ? { ...formData, farm_location: location } : formData)
      if (error) throw error
      setMessage({ type: 'success', text: t('profile.profileUpdated') })
    } catch (err) {
      setMessage({ type: 'error', text: err.message })
    } finally {
      setSaving(false)
    }
  }

  const handleKycUpload = async (e) => {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setMessage({ type: 'error', text: t('profile.fileTooLarge') })
      return
    }

    setUploading(true)
    try {
      const fileName = `kyc/${profile.farmer_id}/${Date.now()}-${file.name}`
      const { error: uploadError } = await supabase.storage.from('documents').upload(fileName, file)
      if (uploadError) throw uploadError

      const { error: updateError } = await supabase
        .from('farmers')
        .update({ kyc_document_url: fileName })
        .eq('farmer_id', profile.farmer_id)
      if (updateError) throw updateError

      await updateProfile({ kyc_document_url: fileName })
      setMessage({ type: 'success', text: t('profile.kycUploadedSuccess') })
    } catch (err) {
      setMessage({ type: 'error', text: err.message })
    } finally {
      setUploading(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 pb-12">
      <div className="plane-1 p-6">
        <h1 className="text-3xl font-display font-semibold text-loam">{t('profile.title')}</h1>
        <p className="text-sm text-muted mt-1">{t('profile.subtitle')}</p>
      </div>

      <div className="plane-1 p-6 sm:p-7 space-y-6">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 bg-canopy rounded-2xl flex items-center justify-center shrink-0">
            <User className="w-8 h-8 text-white" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-loam">{profile?.full_name || tc('profile.farmer')}</h2>
            <p className="text-sm text-muted">
              {profile?.district ? translateDistrict(td, profile.district) : tc('defaults.karnataka')}
            </p>
            <div className="flex items-center gap-2 mt-2">
              <Badge variant={profile?.is_verified ? 'success' : 'warning'} size="sm">
                {profile?.is_verified ? t('profile.verified') : t('profile.notVerified')}
              </Badge>
              <Badge variant="primary" size="sm">
                <span className="num-tabular">{t('profile.trustScore')}: {formatLocalizedNumber(profile?.trust_score || 50, i18n.language)}%</span>
              </Badge>
            </div>
          </div>
        </div>

        <div className="border-t border-hairline pt-6 space-y-4">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">{t('profile.personalInfo')}</h3>
          <div>
            <label className="block text-sm font-medium text-loam mb-1.5">{t('profile.fullName')}</label>
            <input
              type="text"
              value={formData.full_name}
              onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
              className="w-full px-4 py-2.5 bg-surface border border-hairline rounded-xl text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-loam mb-1.5">{t('profile.district')}</label>
            <select
              value={formData.district}
              onChange={(e) => setFormData({ ...formData, district: e.target.value })}
              className="w-full px-4 py-2.5 bg-surface border border-hairline rounded-xl text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
            >
              <option value="">{t('profile.selectDistrict')}</option>
              {DISTRICTS.map((d) => <option key={d} value={d}>{translateDistrict(td, d)}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-loam mb-1.5">{t('profile.landSize')}</label>
            <input
              type="number"
              step="0.1"
              min="0"
              value={formData.land_size}
              onChange={(e) => setFormData({ ...formData, land_size: e.target.value })}
              className="w-full px-4 py-2.5 bg-surface border border-hairline rounded-xl text-sm num-tabular text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
            />
          </div>

          <FarmLocation value={location} saved={profile?.farm_location ?? null} district={formData.district}
            onChange={setLocation} onPending={setMapPending} disabled={saving} />
          <button onClick={handleSave} disabled={saving || mapPending} className="btn-canopy px-5 py-2.5 text-sm gap-2 disabled:opacity-50">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} /> : <Save className="w-4 h-4" strokeWidth={1.75} />}
            {saving ? t('profile.saving') : t('profile.updateProfile')}
          </button>
        </div>
      </div>

      <div className="plane-1 p-6 space-y-4">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">{t('profile.orderTrackRecord')}</h3>
        <div className="grid grid-cols-2 gap-4">
          <div className="p-4 bg-canvas border border-hairline rounded-xl text-center">
            <Award className="w-7 h-7 text-canopy mx-auto mb-2" strokeWidth={1.75} />
            <p className="text-2xl font-bold text-loam num-tabular">{formatLocalizedNumber(profile?.completed_orders || 0, i18n.language)}</p>
            <p className="text-muted text-xs mt-1">{t('profile.completedOrders')}</p>
          </div>
          <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-center">
            <AlertCircle className="w-7 h-7 text-status-dispute mx-auto mb-2" strokeWidth={1.75} />
            <p className="text-2xl font-bold text-status-dispute num-tabular">{formatLocalizedNumber(profile?.disputed_orders || 0, i18n.language)}</p>
            <p className="text-muted text-xs mt-1">{t('profile.disputedOrders')}</p>
          </div>
        </div>
      </div>

      <CreditScoreCard />

      <div className="plane-1 p-6 space-y-4">
        <h3 className="text-sm font-semibold text-loam flex items-center gap-2">
          <FileText className="w-4 h-4 text-canopy" strokeWidth={1.75} />
          {t('profile.kycDocuments')}
        </h3>
        <input
          type="file"
          accept=".pdf,.jpg,.jpeg,.png"
          onChange={handleKycUpload}
          className="hidden"
          id="kyc-upload"
          disabled={uploading}
        />
        <button
          type="button"
          onClick={() => document.getElementById('kyc-upload').click()}
          disabled={uploading}
          className="w-full py-3 bg-oat hover:bg-canopy-tint border border-hairline text-loam font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
        >
          <Camera className="w-4 h-4 text-canopy" strokeWidth={1.75} />
          <span>{uploading ? t('profile.uploading') : t('profile.uploadKyc')}</span>
        </button>
        {profile?.kyc_document_url && (
          <p className="text-xs text-status-verified flex items-center gap-1.5 font-semibold">
            <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
            <span>{t('profile.kycUploaded')}</span>
          </p>
        )}
      </div>

      <div className="plane-1 p-6 space-y-4">
        <h3 className="text-sm font-semibold text-loam flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-canopy" strokeWidth={1.75} />
          {t('profile.kyc.sectionTitle')}
        </h3>
        <p className="text-xs text-muted">{t('profile.kyc.subtitle')}</p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('profile.kyc.documentType')}
            </label>
            <input
              type="text"
              value={kycForm.document_type}
              onChange={(e) => setKycForm({ ...kycForm, document_type: e.target.value })}
              placeholder={t('profile.kyc.documentTypePlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('profile.kyc.referenceLabel')}
            </label>
            <input
              type="text"
              value={kycForm.reference}
              onChange={(e) => setKycForm({ ...kycForm, reference: e.target.value })}
              placeholder={t('profile.kyc.referencePlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline font-mono text-sm text-loam num-tabular focus:outline-none focus:border-canopy"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleKycSubmit}
          disabled={kycSubmitting}
          className="btn-canopy px-5 py-2.5 text-sm gap-2 disabled:opacity-50"
        >
          {kycSubmitting ? <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} /> : <Save className="w-4 h-4" strokeWidth={1.75} />}
          {kycSubmitting ? t('profile.kyc.submitting') : t('profile.kyc.submit')}
        </button>

        {kycStatus && (
          <div className="pt-4 border-t border-hairline space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              {t('profile.kyc.statusTitle')}
            </p>
            <div className="flex items-center gap-2.5 flex-wrap">
              <Badge
                size="sm"
                variant={
                  ['approved', 'verified', 'fulfilled'].includes(kycStatus.status) ? 'success'
                    : kycStatus.status === 'rejected' ? 'danger'
                    : 'warning'
                }
              >
                {t(`profile.kyc.status.${kycStatus.status}`, { defaultValue: kycStatus.status })}
              </Badge>
              {kycStatus.document_type && (
                <span className="text-xs text-muted">{kycStatus.document_type}</span>
              )}
              {kycStatus.reference && (
                <span className="text-xs text-muted font-mono num-tabular">{kycStatus.reference}</span>
              )}
            </div>
          </div>
        )}
      </div>

      {message.text && (
        <div
          className={`fixed bottom-6 right-6 p-4 rounded-xl shadow-plane-2 border flex items-center gap-2 text-sm font-semibold ${
            message.type === 'success'
              ? 'bg-surface border-status-verified/30 text-status-verified'
              : 'bg-surface border-status-dispute/30 text-status-dispute'
          }`}
        >
          {message.type === 'success' ? <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} /> : <AlertCircle className="w-4 h-4" strokeWidth={1.75} />}
          <span>{message.text}</span>
        </div>
      )}
    </div>
  )
}
