// CropDoctor - Editorial Plant Disease Diagnosis powered by Gemini & Weather Context
import { useState, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { API_BASE } from '../../lib/api'
import { useAuth } from '../../hooks/useAuth'
import {
  Camera, Loader2, AlertCircle, CheckCircle2, RotateCcw,
  Stethoscope, CloudSun
} from 'lucide-react'
import { translateCrop, translateDistrict, translateDiseaseIssue, translateDiseaseAction, translateDiseaseCause, formatLocalizedNumber } from '../../lib/i18nData'

const SUPPORTED_CROPS = [
  'Tomato', 'Potato', 'Onion', 'Rice', 'Chilli', 'Cabbage',
  'Banana', 'Mango', 'Cauliflower', 'Brinjal', 'Okra', 'Pumpkin',
  'Carrot', 'Beetroot', 'Coconut', 'Cucumber', 'Spinach', 'Capsicum',
  'Peas', 'Radish', 'Grapes', 'Papaya', 'Guava', 'Apple',
  'Orange', 'Lemon', 'Pomegranate', 'Watermelon', 'Pineapple', 'Strawberry',
  'Jackfruit', 'Sapota',
]

const DISTRICT_OPTIONS = [
  'Bangalore Urban', 'Bangalore Rural', 'Mysore', 'Hubli', 'Dharwad',
  'Mangalore', 'Belgaum', 'Gulbarga', 'Bidar', 'Raichur', 'Koppal',
  'Bellary', 'Chitradurga', 'Davangere', 'Shimoga', 'Tumkur', 'Kolar', 'Mandya'
]

const SAMPLE_DISEASE_PHOTOS = [
  {
    key: 'tomato',
    crop: 'Tomato',
    url: 'https://images.unsplash.com/photo-1592417817098-8f3d6eb231fc?fm=jpg&fit=crop&w=1200&q=80',
  },
  {
    key: 'potato',
    crop: 'Potato',
    url: 'https://images.unsplash.com/photo-1518977676601-b53f82aba655?fm=jpg&fit=crop&w=1200&q=80',
  },
  {
    key: 'onion',
    crop: 'Onion',
    url: 'https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?fm=jpg&fit=crop&w=1200&q=80',
  },
  {
    key: 'rice',
    crop: 'Rice',
    url: 'https://images.unsplash.com/photo-1586201375761-83865001e31c?fm=jpg&fit=crop&w=1200&q=80',
  },
]

export default function CropDoctor() {
  const { t, i18n } = useTranslation('farmer')
  const { t: td } = useTranslation('data')
  const { profile } = useAuth()
  const [selectedCrop, setSelectedCrop] = useState('Tomato')
  const [district, setDistrict] = useState(profile?.district || 'Bangalore Urban')
  const [imagePreview, setImagePreview] = useState(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const fileInputRef = useRef(null)

  const districtOptions = DISTRICT_OPTIONS.includes(district)
    ? DISTRICT_OPTIONS
    : [district, ...DISTRICT_OPTIONS]

  const pending = useRef(null)
  useEffect(() => () => pending.current?.abort(), [])
  useEffect(() => () => {
    if (imagePreview?.startsWith('blob:')) URL.revokeObjectURL(imagePreview)
  }, [imagePreview])

  const runDiagnosis = async (file, sample) => {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    const { signal } = controller
    const timeout = setTimeout(() => controller.abort(), 50000)
    setAnalyzing(true)
    setError('')
    setResult(null)
    setImagePreview(null)
    try {
      // Older servers silently substitute preset results and may send uploads to Roboflow.
      const capabilities = await fetch(`${API_BASE}/vision/supported-crops`, { signal, cache: 'no-store' })
      if (!capabilities.ok) throw new Error()
      const { diagnosis_provider: provider } = await capabilities.json()
      if (signal.aborted) return
      if (provider !== 'gemini') {
        setError('cropDoctor.restartBackend')
        return
      }
      let photo = file
      if (sample) {
        setSelectedCrop(sample.crop)
        const source = await fetch(sample.url, { signal })
        if (!source.ok) throw new Error()
        photo = await source.blob()
      }
      if (signal.aborted) return
      if (!photo.size || photo.size > 10 * 1024 * 1024 ||
          !['image/jpeg', 'image/png', 'image/webp'].includes(photo.type)) {
        setError('cropDoctor.supportsFormats')
        return
      }
      setImagePreview(URL.createObjectURL(photo))
      const body = new FormData()
      body.append('crop_type', sample?.crop || selectedCrop)
      body.append('district', district)
      body.append('language', i18n.resolvedLanguage || 'en')
      body.append('image', photo, 'crop')
      const response = await fetch(`${API_BASE}/vision/diagnose-crop`, {
        method: 'POST', body, signal,
      })
      if (!response.ok) throw new Error()
      const data = await response.json()
      if (signal.aborted) return
      if (data.provider !== 'gemini') {
        setError('cropDoctor.restartBackend')
        return
      }
      if (!data.likely_issue || !data.recommended_action || !Number.isFinite(data.confidence)) throw new Error()
      if (!signal.aborted) setResult(data)
    } catch {
      if (pending.current === controller) setError('cropDoctor.diagnosisFailed')
    } finally {
      clearTimeout(timeout)
      if (pending.current === controller) {
        pending.current = null
        setAnalyzing(false)
      }
    }
  }

  const reset = () => {
    pending.current?.abort()
    pending.current = null
    setAnalyzing(false)
    setImagePreview(null)
    setResult(null)
    setError('')
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const weatherDistrict = result?.weather_context
    ? translateDistrict(td, result.weather_context.district)
    : ''

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <div className="plane-1 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-canopy-tint text-canopy rounded-full text-xs font-semibold border border-canopy/15">
            <Stethoscope className="w-3.5 h-3.5" strokeWidth={1.75} />
            {t('cropDoctor.badge')}
          </span>
          <h1 className="text-3xl font-display font-semibold text-loam">{t('cropDoctor.pageTitle')}</h1>
          <p className="text-muted text-sm max-w-xl">
            {t('cropDoctor.pageSubtitle')}
          </p>
        </div>

        <div className="bg-oat p-3.5 rounded-xl border border-hairline w-full md:w-56">
          <label htmlFor="crop-doctor-district" className="block text-[10px] text-muted font-semibold uppercase tracking-wider mb-1">
            {t('cropDoctor.districtLocation')}
          </label>
          <select
            id="crop-doctor-district"
            value={district}
            onChange={(e) => { reset(); setDistrict(e.target.value) }}
            className="w-full bg-transparent text-loam font-semibold text-sm focus:outline-none border-b border-hairline focus:border-canopy pb-0.5"
          >
            {districtOptions.map((option) => (
              <option key={option} value={option}>{translateDistrict(td, option)}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-5">
          <div className="plane-1 p-5 space-y-3">
            <label className="block text-xs font-semibold text-muted uppercase tracking-wider">
              {t('cropDoctor.selectCrop')}
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 max-h-56 overflow-y-auto">
              {SUPPORTED_CROPS.map((crop) => (
                <button
                  key={crop}
                  aria-pressed={selectedCrop === crop}
                  onClick={() => { if (crop !== selectedCrop) { reset(); setSelectedCrop(crop) } }}
                  className={`px-1 break-words py-2 rounded-xl text-xs font-semibold transition-colors border ${
                    selectedCrop === crop
                      ? 'bg-canopy text-accent-ink border-canopy'
                      : 'bg-canvas border-hairline text-loam hover:bg-oat'
                  }`}
                >
                  {translateCrop(td, crop)}
                </button>
              ))}
            </div>
          </div>

          <div className="plane-1 p-5 text-center space-y-3">
            <label className="block text-xs font-semibold text-muted uppercase tracking-wider text-left">
              {t('cropDoctor.uploadLeaf')}
            </label>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={event => {
                const file = event.target.files[0]
                event.target.value = ''
                if (file) runDiagnosis(file)
              }}
              className="hidden"
              id="crop-photo-input"
            />

            <div
              onClick={() => document.getElementById('crop-photo-input').click()}
              className="w-full aspect-[4/3] border border-dashed border-canopy/40 bg-canvas hover:bg-oat/60 rounded-xl flex flex-col items-center justify-center cursor-pointer transition-colors overflow-hidden"
            >
              {imagePreview ? (
                <img src={imagePreview} alt={t('cropDoctor.cropPreviewAlt')} className="w-full h-full object-cover" />
              ) : (
                <div className="space-y-2 p-4">
                  <Camera className="w-9 h-9 text-canopy mx-auto" strokeWidth={1.75} />
                  <p className="text-xs font-semibold text-loam">{t('cropDoctor.clickUpload')}</p>
                  <p className="text-[11px] text-muted">{t('cropDoctor.supportsFormats')}</p>
                </div>
              )}
            </div>

            {analyzing && (
              <div className="flex items-center justify-center gap-2 text-canopy text-xs font-semibold">
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                <span>{t('cropDoctor.analyzingSymptoms')}</span>
              </div>
            )}
          </div>

          <div className="plane-1 p-5 space-y-3">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider">{t('cropDoctor.samplePhotos')}</p>
            <div className="grid grid-cols-2 gap-2.5">
              {SAMPLE_DISEASE_PHOTOS.map((sample) => {
                const sampleLabel = translateCrop(td, sample.crop)
                return (
                  <button
                    key={sample.key}
                    onClick={() => runDiagnosis(null, sample)}
                    className="p-2 bg-canvas hover:bg-canopy-tint border border-hairline rounded-xl text-left transition-colors space-y-1.5"
                  >
                    <div className="aspect-[4/3] rounded-lg overflow-hidden bg-oat">
                      <img
                        src={sample.url}
                        alt={sampleLabel}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <p className="text-[11px] font-semibold text-loam truncate">{sampleLabel}</p>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-5">
          {error && (
            <div className="p-4 bg-status-dispute-tint border border-status-dispute/25 rounded-xl text-xs text-status-dispute font-semibold">
              {t(error)}
            </div>
          )}

          {result ? (
            <div className="plane-1 p-6 space-y-5 animate-reveal">
              <div className="flex items-center justify-between border-b border-hairline pb-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 bg-terracotta-tint text-terracotta rounded-xl flex items-center justify-center shrink-0">
                    <Stethoscope className="w-5 h-5" strokeWidth={1.75} />
                  </div>
                  <div>
                    <p className="text-xs text-muted font-semibold uppercase tracking-wider">{t('cropDoctor.aiDiagnosis')}</p>
                    <h3 className="text-xl font-display font-semibold text-loam">{translateDiseaseIssue(td, selectedCrop, result.likely_issue)}</h3>
                  </div>
                </div>

                <span className="px-3 py-1 bg-canopy-tint text-status-verified rounded-full font-semibold text-xs border border-status-verified/20 num-tabular">
                  {t('cropDoctor.match', { percent: formatLocalizedNumber(Math.round((result.confidence) * 100), i18n.language) })}
                </span>
              </div>

              {result.weather_context && (
                <div className="p-4 bg-oat border border-hairline rounded-xl space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-semibold text-canopy">
                      <CloudSun className="w-4 h-4" strokeWidth={1.75} />
                      {t('cropDoctor.weatherContext', { district: weatherDistrict })}
                    </div>
                    <span className="text-xs num-tabular font-semibold text-terracotta">
                      {t('cropDoctor.weatherStats', {
                        temp: formatLocalizedNumber(result.weather_context.temperature_c, i18n.language),
                        humidity: formatLocalizedNumber(result.weather_context.humidity_pct, i18n.language),
                      })}
                    </span>
                  </div>
                  <p className="text-xs text-loam leading-relaxed">{td('weather.advisoryHumidity', {
                    humidity: formatLocalizedNumber(result.weather_context.humidity_pct, i18n.language),
                    district: translateDistrict(td, weatherDistrict),
                    defaultValue: result.weather_context.advisory,
                  })}</p>
                </div>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-semibold text-muted uppercase tracking-wider flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-status-verified" strokeWidth={1.75} />
                  {t('cropDoctor.recommendedAction')}
                </h4>
                <div className="p-4 bg-canopy-tint/60 border border-canopy/20 rounded-xl text-loam text-sm leading-relaxed">
                  {translateDiseaseAction(td, selectedCrop, result.recommended_action)}
                </div>
              </div>

              {result.possible_causes?.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-muted uppercase tracking-wider flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-terracotta" strokeWidth={1.75} />
                    {t('cropDoctor.identifiedSymptoms')}
                  </h4>
                  <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {result.possible_causes.map((symptom, i) => (
                      <li key={i} className="p-3 bg-canvas rounded-xl text-xs font-medium text-loam border border-hairline">
                        {translateDiseaseCause(td, selectedCrop, i, symptom)}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <p className="text-xs text-muted">{t('cropDoctor.disclaimer')}</p>
              <button
                onClick={reset}
                className="w-full py-3 bg-oat hover:bg-hairline text-loam font-semibold rounded-xl text-xs transition-colors flex items-center justify-center gap-2"
              >
                <RotateCcw className="w-4 h-4" strokeWidth={1.75} /> {t('cropDoctor.analyzeAnotherSample')}
              </button>
            </div>
          ) : (
            <div className="plane-1 p-12 text-center space-y-3">
              <Stethoscope className="w-12 h-12 text-muted/40 mx-auto" strokeWidth={1.75} />
              <h3 className="text-lg font-semibold text-loam">{t('cropDoctor.noSampleTitle')}</h3>
              <p className="text-muted text-sm max-w-sm mx-auto">
                {t('cropDoctor.noSampleDesc')}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
