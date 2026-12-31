// CreateListing - Editorial Produce Listing Form with AI Quality Grading
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { API_BASE } from '../../lib/api'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { Camera, Loader2, CheckCircle2, AlertCircle, X } from 'lucide-react'
import { translateCrop, translateDistrict, formatLocalizedNumber } from '../../lib/i18nData'
import { refreshPriceInsights } from '../../lib/marketApi'
import { fetchMyListings, createListingItem, updateListingItem } from '../../lib/inventoryApi'
import PriceInsightsPanel from '../../components/market/PriceInsightsPanel'

const CROPS = [
  'Tomato', 'Onion', 'Potato', 'Rice', 'Wheat', 'Maize', 'Ragi',
  'Coconut', 'Banana', 'Mango', 'Chilli', 'Cabbage', 'Cauliflower',
  'Brinjal', 'Okra', 'Pumpkin', 'Carrot', 'Beetroot', 'Groundnut',
  'Soybean', 'Cotton', 'Sugarcane', 'Chickpea', 'Pigeon Pea'
]

const DISTRICTS = [
  'Bangalore Urban', 'Bangalore Rural', 'Mysore', 'Hubli', 'Dharwad',
  'Mangalore', 'Belgaum', 'Gulbarga', 'Bidar', 'Raichur', 'Koppal',
  'Bellary', 'Chitradurga', 'Davangere', 'Shimoga', 'Tumkur', 'Kolar'
]

export default function CreateListing() {
  const { t, i18n } = useTranslation('farmer')
  const { t: tc } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const navigate = useNavigate()
  const { user, isDemo } = useAuth()
  const [searchParams] = useSearchParams()
  const editId = searchParams.get('edit')
  const isEditing = !!editId

  const [formData, setFormData] = useState({
    crop_type: '',
    qty_avail: '',
    price: '',
    district: '',
    pooling_enabled: false,
    pooling_threshold: '',
    ai_grade: '',
  })
  const [gradeResult, setGradeResult] = useState(null)
  const [grading, setGrading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)
  const [imagePreview, setImagePreview] = useState(null)

  useEffect(() => {
    if (isEditing) {
      fetchListing(editId)
    }
  }, [editId])

  const fetchListing = async (id) => {
    try {
      let data = null
      if (isDemo) {
        try {
          const stored = JSON.parse(localStorage.getItem('agrimart_custom_listings') || '[]')
          data = (Array.isArray(stored) ? stored : []).find((row) => String(row.id) === String(id)) || null
        } catch { data = null }
        if (!data) {
          const demoDefaults = {
            'lst-demo-1': { id: 'lst-demo-1', crop_type: 'Tomato', qty_avail: 500, price: 28, district: 'Bangalore Urban', pooling_enabled: false, pooling_threshold: '', ai_grade: 'A' },
            'lst-demo-2': { id: 'lst-demo-2', crop_type: 'Rice', qty_avail: 1200, price: 44, district: 'Mandya', pooling_enabled: true, pooling_threshold: 1000, ai_grade: 'A' },
          }
          data = demoDefaults[id] || null
        }
      } else {
        const mine = await fetchMyListings()
        data = mine.find((row) => String(row.id) === String(id)) || null
      }
      if (!data) {
        setError(t('createListing.loadFailed'))
        return
      }
      setFormData({
        crop_type: data.crop_type,
        qty_avail: data.qty_avail,
        price: data.price,
        district: data.district || '',
        pooling_enabled: data.pooling_enabled,
        pooling_threshold: data.pooling_threshold || '',
        ai_grade: data.ai_grade || '',
      })
      if (data.ai_grade) {
        setGradeResult({
          ai_grade: data.ai_grade,
          confidence: 0.9,
          suggested_price_range: { min: data.price * 0.9, max: data.price * 1.1 },
        })
      }
    } catch (err) {
      console.error('Failed to fetch listing:', err)
      setError(t('createListing.loadFailed'))
    }
  }

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
  }

  const handleImageUpload = async (e) => {
    const file = e.target.files[0]
    if (!file) return

    const reader = new FileReader()
    reader.onloadend = () => setImagePreview(reader.result)
    reader.readAsDataURL(file)

    setGrading(true)
    try {
      const imageFormData = new FormData()
      imageFormData.append('crop_type', formData.crop_type)
      imageFormData.append('image', file)

      const session = await supabase.auth.getSession()
      const response = await fetch(`${API_BASE}/vision/grade-crop`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.data.session?.access_token}`,
        },
        body: imageFormData,
      })

      const result = await response.json()
      if (!response.ok) throw new Error(result.detail || t('createListing.gradingFailed'))

      setGradeResult(result)
      setFormData((prev) => ({
        ...prev,
        ai_grade: result.ai_grade,
        price: result.suggested_price_range.max.toString(),
      }))
    } catch (err) {
      setError(err.message)
    } finally {
      setGrading(false)
    }
  }

  const useSuggestedPrice = () => {
    if (gradeResult) {
      setFormData((prev) => ({ ...prev, price: gradeResult.suggested_price_range.max.toString() }))
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      const payload = {
        crop_type: formData.crop_type,
        qty_avail: parseFloat(formData.qty_avail),
        price: parseFloat(formData.price),
        district: formData.district,
        pooling_enabled: formData.pooling_enabled,
        pooling_threshold: formData.pooling_threshold ? parseFloat(formData.pooling_threshold) : null,
        ai_grade: formData.ai_grade || null,
      }

      if (isDemo) {
        let stored = []
        try {
          const parsed = JSON.parse(localStorage.getItem('agrimart_custom_listings') || '[]')
          if (Array.isArray(parsed)) stored = parsed
        } catch { stored = [] }
        if (isEditing) {
          stored = stored.map((row) => (String(row.id) === String(editId)
            ? { ...row, ...payload, qty_reserved: row.qty_reserved || 0, is_active: row.is_active !== false }
            : row))
        } else {
          stored = [{
            id: `local-${Date.now()}`,
            farmer_id: 'farmer-demo-001',
            ...payload,
            qty_reserved: 0,
            is_active: true,
          }, ...stored]
        }
        localStorage.setItem('agrimart_custom_listings', JSON.stringify(stored))
      } else if (isEditing) {
        await updateListingItem(editId, payload)
      } else {
        await createListingItem({
          ...payload,
          qty_reserved: 0,
          is_active: true,
          farmer_id: user.id,
        })
      }

      // Best-effort: recompute the district price-insights cache through the
      // backend (service-role RPC) so buyers see fresh medians.
      refreshPriceInsights(payload.crop_type, payload.district)

      setSuccess(true)
      setTimeout(() => navigate('/farmer/inventory'), 1500)
    } catch (err) {
      console.error('Failed to save listing:', err)
      setError(t('createListing.saveFailed'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6 pb-12">
      <div className="plane-1 p-6">
        <h1 className="text-2xl font-display font-semibold text-loam">
          {isEditing ? t('createListing.editTitle') : t('createListing.title')}
        </h1>
        <p className="text-sm text-muted mt-1">{t('createListing.subtitle')}</p>
      </div>

      <form onSubmit={handleSubmit} className="plane-1 p-6 sm:p-8 space-y-6">
        <div>
          <label className="block text-sm font-semibold text-loam mb-1.5">{t('createListing.cropType')}</label>
          <select
            value={formData.crop_type}
            onChange={(e) => handleChange('crop_type', e.target.value)}
            className="w-full px-4 py-2.5 bg-surface border border-hairline rounded-xl text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
            required
          >
            <option value="">{t('createListing.cropPlaceholder')}</option>
            {CROPS.map((crop) => (
              <option key={crop} value={crop}>{translateCrop(td, crop)}</option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-semibold text-loam mb-1.5">{t('createListing.quantity')}</label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              value={formData.qty_avail}
              onChange={(e) => handleChange('qty_avail', e.target.value)}
              className="w-full px-4 py-2.5 bg-surface border border-hairline rounded-xl text-sm text-loam num-tabular focus:outline-none focus:ring-2 focus:ring-canopy"
              required
            />
          </div>
          <div>
            <label className="block text-sm font-semibold text-loam mb-1.5">{t('createListing.price')}</label>
            <input
              type="number"
              step="0.1"
              min="0.1"
              value={formData.price}
              onChange={(e) => handleChange('price', e.target.value)}
              className="w-full px-4 py-2.5 bg-surface border border-hairline rounded-xl text-sm text-loam num-tabular focus:outline-none focus:ring-2 focus:ring-canopy"
              required
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-semibold text-loam mb-1.5">{t('createListing.district')}</label>
          <select
            value={formData.district}
            onChange={(e) => handleChange('district', e.target.value)}
            className="w-full px-4 py-2.5 bg-surface border border-hairline rounded-xl text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
            required
          >
            <option value="">{t('createListing.districtPlaceholder')}</option>
            {DISTRICTS.map((district) => (
              <option key={district} value={district}>{translateDistrict(td, district)}</option>
            ))}
          </select>
        </div>

        <PriceInsightsPanel
          cropType={formData.crop_type}
          district={formData.district}
          price={parseFloat(formData.price) || undefined}
        />

        <div className="border-t border-hairline pt-6 space-y-3">
          <label className="block text-sm font-semibold text-loam">{t('createListing.aiGrade')}</label>

          <input
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleImageUpload}
            className="hidden"
            id="crop-image"
            disabled={grading}
          />
          <button
            type="button"
            onClick={() => document.getElementById('crop-image').click()}
            disabled={grading}
            className="w-full py-3 px-4 bg-oat hover:bg-canopy-tint border border-hairline text-loam font-semibold text-sm rounded-xl flex items-center justify-center gap-2 transition-colors"
          >
            <Camera className="w-4 h-4 text-canopy" strokeWidth={1.75} />
            <span>{grading ? t('createListing.grading') : t('createListing.gradeButton')}</span>
          </button>

          {imagePreview && (
            <div className="relative max-w-xs mx-auto aspect-[4/3] rounded-xl overflow-hidden border border-hairline">
              <img src={imagePreview} alt={t('createListing.cropPreviewAlt')} className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => setImagePreview(null)}
                aria-label={t('createListing.removeImage')}
                className="absolute top-2 right-2 bg-status-dispute text-accent-ink p-1.5 rounded-full"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          )}

          {gradeResult && (
            <div className="bg-canopy-tint border border-canopy/20 rounded-xl p-4 space-y-1">
              <div className="flex items-center gap-2 text-canopy">
                <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                <span className="font-semibold text-sm">
                  {t('createListing.gradeResult', { grade: gradeResult.ai_grade, confidence: formatLocalizedNumber(Math.round(gradeResult.confidence * 100), i18n.language) })}
                </span>
              </div>
              <p className="text-loam text-xs num-tabular">
                {t('createListing.suggestedPrice', { min: formatLocalizedNumber(gradeResult.suggested_price_range.min, i18n.language), max: formatLocalizedNumber(gradeResult.suggested_price_range.max, i18n.language) })}
              </p>
              <button
                type="button"
                onClick={useSuggestedPrice}
                className="text-xs font-semibold text-canopy underline"
              >
                {t('createListing.useSuggestedPrice')}
              </button>
            </div>
          )}
        </div>

        <div className="border-t border-hairline pt-6">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.pooling_enabled}
              onChange={(e) => handleChange('pooling_enabled', e.target.checked)}
              className="w-4 h-4 accent-canopy rounded"
            />
            <span className="text-sm font-semibold text-loam">{t('createListing.enablePooling')}</span>
          </label>
          {formData.pooling_enabled && (
            <div className="mt-3">
              <label className="block text-sm font-medium text-loam mb-1.5">{t('createListing.poolingThreshold')}</label>
              <input
                type="number"
                step="1"
                min="1"
                value={formData.pooling_threshold}
                onChange={(e) => handleChange('pooling_threshold', e.target.value)}
                className="w-full px-4 py-2.5 bg-surface border border-hairline rounded-xl text-sm text-loam num-tabular focus:outline-none focus:ring-2 focus:ring-canopy"
              />
            </div>
          )}
        </div>

        {error && (
          <div className="p-3.5 bg-status-dispute-tint border border-status-dispute/25 rounded-xl flex items-center gap-2 text-status-dispute text-sm">
            <AlertCircle className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>{error}</span>
          </div>
        )}

        <div className="flex gap-3 pt-2">
          <button type="submit" disabled={submitting} className="btn-canopy flex-1 py-3 text-sm gap-2">
            {submitting ? (
              <>
                <Loader2 className="animate-spin w-4 h-4" strokeWidth={1.75} />
                {t('createListing.creating')}
              </>
            ) : (
              t('createListing.submit')
            )}
          </button>
          <button
            type="button"
            onClick={() => navigate('/farmer/inventory')}
            className="flex-1 py-3 bg-surface hover:bg-oat text-loam border border-hairline font-semibold text-sm rounded-xl transition-colors"
          >
            {tc('actions.cancel')}
          </button>
        </div>
      </form>

      {success && (
        <div className="plane-1 p-6 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 text-status-verified mx-auto" strokeWidth={1.75} />
          <h2 className="text-lg font-semibold text-canopy">{t('createListing.success')}</h2>
        </div>
      )}
    </div>
  )
}
