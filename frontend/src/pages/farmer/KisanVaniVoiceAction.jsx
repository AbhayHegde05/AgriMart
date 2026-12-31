// KisanVaniVoiceAction - Focused, distraction-free voice console with calm SVG waveform
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  Mic, MicOff, Loader2, CheckCircle2, AlertTriangle, RotateCcw,
  Volume2, VolumeX, Languages, Sprout, ShieldCheck, Wifi, WifiOff,
  Lightbulb, ArrowRight, IndianRupee
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useVoiceAgent } from '../../hooks/useVoiceAgent'
import { Card } from '../../components/ui'
import { translateCrop, translateDistrict, translateDataValue, formatLocalizedNumber } from '../../lib/i18nData'

const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'hi', name: 'Hindi', native: 'हिंदी' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
]

const SAMPLE_PROMPTS = [
  { labelKey: 'kisanVani.samplePrompts.one', text: 'list 30kg of tomato, 25rs per kg' },
  { labelKey: 'kisanVani.samplePrompts.two', text: '5 क्विंटल प्याज़, 30 रुपये प्रति किलो' },
  { labelKey: 'kisanVani.samplePrompts.three', text: 'ನನ್ನ ಬಳಿ 200 ಕಿಲೋ ಟೊಮ್ಯಾಟೊ 28 ರೂಪಾಯಿ ಬೆಂಗಳೂರಿನಲ್ಲಿ ಇದೆ' },
  { labelKey: 'kisanVani.samplePrompts.four', text: 'What is the market price of Tomato in Bangalore?' },
]

const STEPS = [
  { key: 'listening', labelKey: 'kisanVani.steps.listening' },
  { key: 'creating', labelKey: 'kisanVani.steps.creating' },
  { key: 'created', labelKey: 'kisanVani.steps.created' },
]

const WAVE_BARS = [14, 24, 34, 20, 38, 28, 18, 32, 22, 16]

function getStepIndex(status) {
  if (status === 'listening') return 0
  if (status === 'creating') return 1
  if (['created', 'flagged', 'market_rates'].includes(status)) return 2
  return -1
}

export default function KisanVaniVoiceAction() {
  const { t, i18n } = useTranslation('farmer')
  const { t: tc } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const navigate = useNavigate()
  const { user, profile } = useAuth()

  const selectedLanguage = (i18n.resolvedLanguage || i18n.language).split(/[-_]/)[0]
  const [manualText, setManualText] = useState('')

  const {
    connected,
    offlineMode,
    sttProvider,
    recording,
    processing,
    transcript,
    isTranscriptFinal,
    detectedLanguage,
    actionPayload,
    executionStatus,
    audioPlaying,
    lastSpokenReply,
    error,
    startRecording,
    stopRecording,
    sendTextPrompt,
    clearAudioQueue,
    reset,
    reconnect,
  } = useVoiceAgent({
    selectedLanguage,
    userId: user?.id,
    farmerDistrict: profile?.district || 'Bangalore Urban',
  })

  const activeStepIdx = getStepIndex(executionStatus.status)

  const handleSubmitText = (e) => {
    e?.preventDefault()
    if (recording || processing || !manualText.trim()) return
    sendTextPrompt(manualText, selectedLanguage)
  }

  const detectedLanguageLabel = (() => {
    const code = (detectedLanguage || '').split(/[-_]/)[0].toLowerCase()
    if (code === 'en') return tc('language.english')
    if (code === 'hi') return tc('language.hindi')
    if (code === 'kn') return tc('language.kannada')
    return detectedLanguage
  })()

  const riskLevelKey = executionStatus.riskLevel
    ? `kisanVani.riskLevels.${String(executionStatus.riskLevel).toLowerCase()}`
    : null

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      {/* Editorial Console Header */}
      <div className="plane-1 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-canopy-tint text-canopy rounded-full text-xs font-semibold border border-canopy/15">
              <Mic className="w-3.5 h-3.5" strokeWidth={1.75} />
              {t('kisanVani.consoleBadge')}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                connected
                  ? 'bg-canopy-tint text-status-verified border-status-verified/20'
                  : 'bg-oat text-muted border-hairline'
              }`}
            >
              {connected ? <Wifi className="w-3.5 h-3.5" strokeWidth={1.75} /> : <WifiOff className="w-3.5 h-3.5" strokeWidth={1.75} />}
              {connected
                ? t('kisanVani.liveStream', { provider: sttProvider.toUpperCase() })
                : t('kisanVani.restFallback')}
            </span>
          </div>

          <h1 className="text-3xl font-display font-semibold text-loam">
            {t('kisanVani.title')}
          </h1>
          <p className="text-muted text-sm max-w-xl leading-relaxed">
            {t('kisanVani.subtitleLong')}
          </p>
        </div>

        <div
          role="group"
          aria-label={t('kisanVani.selectLanguage')}
          className="bg-oat p-1.5 rounded-xl border border-hairline flex gap-1 shrink-0"
        >
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              aria-pressed={selectedLanguage === lang.code}
              onClick={() => i18n.changeLanguage(lang.code)}
              title={tc(`language.${lang.code === 'en' ? 'english' : lang.code === 'hi' ? 'hindi' : 'kannada'}`)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                selectedLanguage === lang.code
                  ? 'bg-surface text-canopy shadow-plane-1 border border-hairline'
                  : 'text-muted hover:text-loam border border-transparent'
              }`}
            >
              {lang.native}
            </button>
          ))}
        </div>
      </div>

      {/* Offline Banner */}
      {offlineMode && !connected && (
        <div className="flex items-center justify-between gap-4 px-5 py-3 bg-terracotta-tint border border-terracotta/25 rounded-xl text-loam text-xs font-semibold">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-terracotta shrink-0" strokeWidth={1.75} />
            <span>{t('kisanVani.offlineBanner')}</span>
          </div>
          <button
            onClick={reconnect}
            className="px-3 py-1.5 bg-canopy text-accent-ink rounded-lg hover:bg-canopy-hover transition-colors"
          >
            {t('kisanVani.reconnect')}
          </button>
        </div>
      )}

      {/* Execution Status Stepper */}
      <Card padding="md">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {STEPS.map((step, idx) => {
            const isActive = activeStepIdx === idx
            const isDone = activeStepIdx > idx || (idx === 2 && executionStatus.status === 'created')
            return (
              <div
                key={step.key}
                className={`flex items-center gap-3 p-3 rounded-xl border transition-colors ${
                  isDone
                    ? 'bg-canopy-tint border-canopy/20 text-canopy'
                    : isActive
                    ? 'bg-terracotta-tint border-terracotta/30 text-loam'
                    : 'bg-canvas border-hairline text-muted'
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold shrink-0 num-tabular ${
                    isDone
                      ? 'bg-canopy text-accent-ink'
                      : isActive
                      ? 'bg-terracotta text-accent-ink'
                      : 'bg-oat text-muted'
                  }`}
                >
                  {isDone ? <CheckCircle2 className="w-4 h-4" strokeWidth={2} /> : idx + 1}
                </div>
                <span className="text-xs font-semibold">{t(step.labelKey)}</span>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Main Voice Dock + Side-by-Side Transcript & Order Confirmation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Tactile Mic Console */}
        <Card className="lg:col-span-5 text-center space-y-6" padding="lg">
          <div className="py-2 space-y-4">
            <button
              onClick={recording ? stopRecording : startRecording}
              disabled={processing && !recording}
              aria-label={recording ? t('kisanVani.stopRecording') : t('kisanVani.startRecording')}
              className={`w-28 h-28 mx-auto rounded-full flex items-center justify-center transition-all duration-200 ease-tactile border ${
                recording
                  ? 'bg-status-dispute text-accent-ink border-status-dispute shadow-plane-2'
                  : 'bg-canopy hover:bg-canopy-hover text-accent-ink border-canopy shadow-plane-2 hover:-translate-y-0.5'
              }`}
            >
              {processing && !recording ? (
                <Loader2 className="w-10 h-10 animate-spin" strokeWidth={1.75} />
              ) : recording ? (
                <MicOff className="w-10 h-10" strokeWidth={1.75} />
              ) : (
                <Mic className="w-10 h-10" strokeWidth={1.75} />
              )}
            </button>

            {/* Calm SVG Waveform Bar (animated only while listening) */}
            <div className="flex items-center justify-center h-10" aria-hidden="true">
              <svg width="160" height="40" viewBox="0 0 160 40" className="overflow-visible">
                {WAVE_BARS.map((h, i) => (
                  <rect
                    key={i}
                    x={i * 16 + 4}
                    y={(40 - h) / 2}
                    width="6"
                    height={recording ? h : 8}
                    rx="3"
                    className={recording ? 'voice-wave-bar' : ''}
                    style={
                      recording
                        ? { fill: 'var(--accent-primary)', animationDelay: `${i * 75}ms`, transformBox: 'fill-box' }
                        : { fill: 'rgb(var(--hairline))', transition: 'all 200ms ease' }
                    }
                  />
                ))}
              </svg>
            </div>

            <p className="text-xs font-semibold text-muted">
              {recording
                ? t('kisanVani.listeningHint')
                : processing
                ? t('kisanVani.processingHint')
                : t('kisanVani.idleHint')}
            </p>

            {audioPlaying && (
              <button
                onClick={clearAudioQueue}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-oat border border-hairline text-loam text-xs font-semibold rounded-full hover:bg-surface"
              >
                <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} /> {t('kisanVani.interruptAudio')}
              </button>
            )}
          </div>

          <form onSubmit={handleSubmitText} className="pt-4 border-t border-hairline text-left space-y-2">
            <label className="block text-xs font-semibold text-muted uppercase tracking-wider">
              {t('kisanVani.typeInstruction')}
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder={t('kisanVani.instructionPlaceholder')}
                className="flex-1 px-3.5 py-2.5 bg-canvas border border-hairline rounded-xl text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
              />
              <button
                type="submit"
                disabled={recording || processing || !manualText.trim()}
                className="btn-canopy px-4 py-2.5 text-sm shrink-0 disabled:opacity-50"
              >
                {tc('actions.send')}
              </button>
            </div>
          </form>

          <div className="pt-2 text-left">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-terracotta" strokeWidth={1.75} /> {t('kisanVani.quickSamples')}
            </p>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_PROMPTS.map((sample, idx) => (
                <button
                  key={idx}
                  disabled={recording || processing}
                  onClick={() => {
                    setManualText(sample.text)
                    sendTextPrompt(sample.text, selectedLanguage)
                  }}
                  className="px-3 py-1.5 bg-canvas hover:bg-canopy-tint border border-hairline hover:border-canopy/30 rounded-xl text-xs font-medium text-loam transition-colors text-left"
                >
                  {t(sample.labelKey)}
                </button>
              ))}
            </div>
          </div>
        </Card>

        {/* Right: Live Transcript + Structured Confirmation Card */}
        <div className="lg:col-span-7 space-y-5">
          <Card padding="lg" className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-canopy">
                <Languages className="w-4 h-4" strokeWidth={1.75} />
                {t('kisanVani.liveTranscript')}
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 bg-oat border border-hairline text-loam rounded-full text-[11px] font-semibold uppercase">
                  {detectedLanguageLabel}
                </span>
                {transcript && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                      isTranscriptFinal ? 'bg-canopy-tint text-canopy' : 'bg-oat text-muted'
                    }`}
                  >
                    {isTranscriptFinal ? t('kisanVani.final') : t('kisanVani.live')}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 bg-canvas border border-hairline rounded-xl min-h-[88px]">
                <p className="text-[11px] font-semibold uppercase text-muted mb-1">{t('kisanVani.spokenScript')}</p>
                <p className="text-sm font-medium text-loam">
                  {transcript || <span className="text-muted italic">{t('kisanVani.transcriptPlaceholder')}</span>}
                </p>
              </div>
              <div className="p-4 bg-oat/55 border border-hairline rounded-xl min-h-[88px]">
                <p className="text-[11px] font-semibold uppercase text-muted mb-1">{t('kisanVani.parsedIntent')}</p>
                <p className="text-sm font-medium text-loam">
                  {actionPayload?.crop_type
                    ? t('kisanVani.parsedIntentFormat', {
                        qty: actionPayload.quantity_kg,
                        crop: translateCrop(td, actionPayload.crop_type),
                        price: actionPayload.price_per_kg,
                        district: translateDistrict(td, actionPayload.district),
                      })
                    : <span className="text-muted italic">{t('kisanVani.parsedPlaceholder')}</span>}
                </p>
              </div>
            </div>
          </Card>

          <Card padding="lg" className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-2">
                <Sprout className="w-4 h-4 text-canopy" strokeWidth={1.75} />
                {t('kisanVani.confirmationTitle')}
              </h3>
              {executionStatus.riskLevel && (
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                    executionStatus.riskLevel === 'HIGH'
                      ? 'bg-status-dispute-tint text-status-dispute border-status-dispute/25'
                      : 'bg-canopy-tint text-status-verified border-status-verified/20'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                  {t('kisanVani.fraudLabel', {
                    level: t(riskLevelKey, { defaultValue: executionStatus.riskLevel }),
                    score: executionStatus.fraudScore ?? 0,
                  })}
                </span>
              )}
            </div>

            {actionPayload?.crop_type && actionPayload?.quantity_kg !== undefined ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">{t('kisanVani.cropType')}</p>
                  <p className="text-lg font-semibold text-loam mt-0.5">{translateCrop(td, actionPayload.crop_type)}</p>
                </div>
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">{t('kisanVani.quantity')}</p>
                  <p className="text-lg font-bold text-loam num-tabular mt-0.5">{formatLocalizedNumber(actionPayload.quantity_kg, i18n.language)} {tc('units.kg')}</p>
                </div>
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">{t('kisanVani.price')}</p>
                  <p className="text-lg font-bold text-canopy num-tabular mt-0.5">₹{formatLocalizedNumber(actionPayload.price_per_kg, i18n.language)}/{tc('units.kg')}</p>
                </div>
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">{t('kisanVani.district')}</p>
                  <p className="text-lg font-semibold text-loam mt-0.5">{translateDistrict(td, actionPayload.district)}</p>
                </div>
              </div>
            ) : executionStatus.marketRates ? (
              <div className="space-y-2">
                {executionStatus.marketRates.map((rate, i) => (
                  <div key={i} className="flex items-center justify-between p-3.5 bg-canvas border border-hairline rounded-xl text-sm">
                    <div>
                      <p className="font-semibold text-loam">{translateDataValue(td, 'markets', rate.market_name)}</p>
                      <p className="text-xs text-muted">{translateCrop(td, rate.crop_type)} ({translateDistrict(td, rate.district)})</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-canopy num-tabular flex items-center justify-end">
                        <IndianRupee className="w-3.5 h-3.5" strokeWidth={1.75} />{formatLocalizedNumber(rate.modal_price, i18n.language)}/{tc('units.kg')}
                      </p>
                      <p className="text-[11px] text-muted num-tabular">₹{formatLocalizedNumber(rate.min_price, i18n.language)}–₹{formatLocalizedNumber(rate.max_price, i18n.language)}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted italic py-2">
                {t('kisanVani.confirmationEmpty')}
              </p>
            )}

            {executionStatus.status === 'created' && (
              <div className="p-4 bg-canopy-tint border border-canopy/20 rounded-xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-canopy">
                  <CheckCircle2 className="w-5 h-5 shrink-0" strokeWidth={1.75} />
                  <div>
                    <p className="font-semibold text-sm">{t('kisanVani.listedInMarketplace')}</p>
                    <p className="text-xs text-muted num-tabular">{t('kisanVani.listingId', { id: executionStatus.listingId })}</p>
                  </div>
                </div>
                <button
                  onClick={() => navigate('/farmer/inventory')}
                  className="btn-canopy px-4 py-2 text-xs gap-1.5 shrink-0"
                >
                  {t('kisanVani.viewInventory')} <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            )}

            {['flagged', 'clarify', 'error'].includes(executionStatus.status) && (
              <div className="p-4 bg-terracotta-tint border border-terracotta/25 rounded-xl flex items-center gap-3 text-loam text-sm">
                <AlertTriangle className="w-5 h-5 text-terracotta shrink-0" strokeWidth={1.75} />
                <span>{executionStatus.message}</span>
              </div>
            )}

            {error && (
              <div className="p-3 bg-status-dispute-tint border border-status-dispute/25 rounded-xl text-xs text-status-dispute font-semibold">
                <span role="alert">{error}</span>
              </div>
            )}
          </Card>

          {(audioPlaying || lastSpokenReply || transcript) && (
            <Card variant="oat" padding="sm" className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${audioPlaying ? 'bg-canopy text-accent-ink' : 'bg-surface border border-hairline text-canopy'}`}>
                  <Volume2 className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {audioPlaying ? t('kisanVani.speakingConfirmation') : t('kisanVani.voiceReply')}
                  </p>
                  <p className="text-sm font-medium text-loam">
                    {lastSpokenReply || t('kisanVani.audioReady')}
                  </p>
                </div>
              </div>
              <button
                onClick={reset}
                className="p-2 bg-surface hover:bg-canvas border border-hairline rounded-xl text-muted hover:text-loam transition-colors"
                title={t('kisanVani.resetSession')}
                aria-label={t('kisanVani.resetSession')}
              >
                <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
