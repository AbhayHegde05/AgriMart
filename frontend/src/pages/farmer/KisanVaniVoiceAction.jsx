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

const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'hi', name: 'Hindi', native: 'हिंदी' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
]

const SAMPLE_PROMPTS = [
  { label: '30 kg Tomato at ₹25 (EN)', text: 'list 30kg of tomato, 25rs per kg', lang: 'en' },
  { label: '5 Quintal Pyaaz at ₹30 (HI)', text: '5 quintal pyaaz, 30 rs/kg', lang: 'hi' },
  { label: '200 kg Tomato (KN)', text: 'ನನ್ನ ಬಳಿ 200 ಕಿಲೋ ಟೊಮ್ಯಾಟೊ 28 ರೂಪಾಯಿ ಬೆಂಗಳೂರಿನಲ್ಲಿ ಇದೆ', lang: 'kn' },
  { label: 'APMC Tomato Benchmark', text: 'What is the market price of Tomato in Bangalore?', lang: 'en' },
]

const STEPS = [
  { key: 'listening', label: 'Listening' },
  { key: 'creating', label: 'Creating Listing' },
  { key: 'created', label: 'Listed in Marketplace' },
]

const WAVE_BARS = [14, 24, 34, 20, 38, 28, 18, 32, 22, 16]

function getStepIndex(status) {
  if (status === 'listening') return 0
  if (status === 'creating') return 1
  if (['created', 'flagged', 'market_rates'].includes(status)) return 2
  return -1
}

export default function KisanVaniVoiceAction() {
  const { t } = useTranslation('farmer')
  const navigate = useNavigate()
  const { user, profile } = useAuth()

  const [selectedLanguage, setSelectedLanguage] = useState('en')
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
    if (!manualText.trim()) return
    sendTextPrompt(manualText, selectedLanguage)
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      {/* Editorial Console Header */}
      <div className="plane-1 p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-canopy-tint text-canopy rounded-full text-xs font-semibold border border-canopy/15">
              <Mic className="w-3.5 h-3.5" strokeWidth={1.75} />
              KisanVani Voice Console
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                connected
                  ? 'bg-canopy-tint text-status-verified border-status-verified/20'
                  : 'bg-oat text-muted border-hairline'
              }`}
            >
              {connected ? <Wifi className="w-3.5 h-3.5" strokeWidth={1.75} /> : <WifiOff className="w-3.5 h-3.5" strokeWidth={1.75} />}
              {connected ? `Live Stream (${sttProvider.toUpperCase()})` : 'REST Fallback Mode'}
            </span>
          </div>

          <h1 className="text-3xl font-display font-semibold text-loam">
            {t('kisanVani.title', 'KisanVani - Voice Listing')}
          </h1>
          <p className="text-muted text-sm max-w-xl leading-relaxed">
            Speak in English, Hindi, or Kannada. Quantities in quintals or tons convert automatically to kilograms, pass fraud checks, and publish under your farmer account.
          </p>
        </div>

        <div className="bg-oat p-1.5 rounded-xl border border-hairline flex gap-1 shrink-0">
          {LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              onClick={() => setSelectedLanguage(lang.code)}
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
            <span>WebSocket offline. Using /voice/parse-listing fallback until server reconnects.</span>
          </div>
          <button
            onClick={reconnect}
            className="px-3 py-1.5 bg-canopy text-white rounded-lg hover:bg-canopy-hover transition-colors"
          >
            Reconnect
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
                      ? 'bg-canopy text-white'
                      : isActive
                      ? 'bg-terracotta text-white'
                      : 'bg-oat text-muted'
                  }`}
                >
                  {isDone ? <CheckCircle2 className="w-4 h-4" strokeWidth={2} /> : idx + 1}
                </div>
                <span className="text-xs font-semibold">{step.label}</span>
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
              aria-label={recording ? 'Stop recording' : 'Start recording'}
              className={`w-28 h-28 mx-auto rounded-full flex items-center justify-center transition-all duration-200 ease-tactile border ${
                recording
                  ? 'bg-status-dispute text-white border-status-dispute shadow-plane-2'
                  : 'bg-canopy hover:bg-canopy-hover text-white border-canopy shadow-plane-2 hover:-translate-y-0.5'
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
                    fill={recording ? '#1B4332' : '#E4E2DA'}
                    className={recording ? 'voice-wave-bar' : ''}
                    style={
                      recording
                        ? { animationDelay: `${i * 75}ms`, transformBox: 'fill-box' }
                        : { transition: 'all 200ms ease' }
                    }
                  />
                ))}
              </svg>
            </div>

            <p className="text-xs font-semibold text-muted">
              {recording
                ? 'Listening now — tap to stop or keep speaking'
                : processing
                ? 'Processing spoken instruction...'
                : 'Tap microphone to speak crop, quantity, and price'}
            </p>

            {audioPlaying && (
              <button
                onClick={clearAudioQueue}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-oat border border-hairline text-loam text-xs font-semibold rounded-full hover:bg-surface"
              >
                <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} /> Interrupt Audio
              </button>
            )}
          </div>

          <form onSubmit={handleSubmitText} className="pt-4 border-t border-hairline text-left space-y-2">
            <label className="block text-xs font-semibold text-muted uppercase tracking-wider">
              Type Voice Instruction
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder="e.g. list 30kg of tomato, 25rs per kg"
                className="flex-1 px-3.5 py-2.5 bg-canvas border border-hairline rounded-xl text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
              />
              <button
                type="submit"
                disabled={processing || !manualText.trim()}
                className="btn-canopy px-4 py-2.5 text-sm shrink-0 disabled:opacity-50"
              >
                Send
              </button>
            </div>
          </form>

          <div className="pt-2 text-left">
            <p className="text-xs font-semibold text-muted uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Lightbulb className="w-3.5 h-3.5 text-terracotta" strokeWidth={1.75} /> Quick Voice Samples
            </p>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_PROMPTS.map((sample, idx) => (
                <button
                  key={idx}
                  onClick={() => {
                    setSelectedLanguage(sample.lang)
                    setManualText(sample.text)
                    sendTextPrompt(sample.text, sample.lang)
                  }}
                  className="px-3 py-1.5 bg-canvas hover:bg-canopy-tint border border-hairline hover:border-canopy/30 rounded-xl text-xs font-medium text-loam transition-colors text-left"
                >
                  {sample.label}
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
                Live Transcript
              </div>
              <div className="flex items-center gap-2">
                <span className="px-2.5 py-0.5 bg-oat border border-hairline text-loam rounded-full text-[11px] font-semibold uppercase">
                  {detectedLanguage}
                </span>
                {transcript && (
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold ${
                      isTranscriptFinal ? 'bg-canopy-tint text-canopy' : 'bg-oat text-muted'
                    }`}
                  >
                    {isTranscriptFinal ? 'FINAL' : 'LIVE'}
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 bg-canvas border border-hairline rounded-xl min-h-[88px]">
                <p className="text-[11px] font-semibold uppercase text-muted mb-1">Spoken Script</p>
                <p className="text-sm font-medium text-loam">
                  {transcript || <span className="text-muted italic">Speak into microphone to see live text...</span>}
                </p>
              </div>
              <div className="p-4 bg-oat/55 border border-hairline rounded-xl min-h-[88px]">
                <p className="text-[11px] font-semibold uppercase text-muted mb-1">Parsed Intent</p>
                <p className="text-sm font-medium text-loam">
                  {actionPayload?.crop_type
                    ? `${actionPayload.quantity_kg} kg ${actionPayload.crop_type} at ₹${actionPayload.price_per_kg}/kg (${actionPayload.district})`
                    : <span className="text-muted italic">Normalized kg and rate appear here...</span>}
                </p>
              </div>
            </div>
          </Card>

          <Card padding="lg" className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted flex items-center gap-2">
                <Sprout className="w-4 h-4 text-canopy" strokeWidth={1.75} />
                Order Confirmation &amp; Guardrails
              </h3>
              {executionStatus.riskLevel && (
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                    executionStatus.riskLevel === 'HIGH'
                      ? 'bg-red-50 text-status-dispute border-red-200'
                      : 'bg-canopy-tint text-status-verified border-status-verified/20'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                  Fraud: {executionStatus.riskLevel} ({executionStatus.fraudScore ?? 0})
                </span>
              )}
            </div>

            {actionPayload?.crop_type && actionPayload?.quantity_kg !== undefined ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">Crop</p>
                  <p className="text-lg font-semibold text-loam mt-0.5">{actionPayload.crop_type}</p>
                </div>
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">Quantity</p>
                  <p className="text-lg font-bold text-loam num-tabular mt-0.5">{actionPayload.quantity_kg} kg</p>
                </div>
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">Price</p>
                  <p className="text-lg font-bold text-canopy num-tabular mt-0.5">₹{actionPayload.price_per_kg}/kg</p>
                </div>
                <div className="p-3.5 bg-canvas rounded-xl border border-hairline">
                  <p className="text-[11px] text-muted font-medium">District</p>
                  <p className="text-lg font-semibold text-loam mt-0.5">{actionPayload.district}</p>
                </div>
              </div>
            ) : executionStatus.marketRates ? (
              <div className="space-y-2">
                {executionStatus.marketRates.map((rate, i) => (
                  <div key={i} className="flex items-center justify-between p-3.5 bg-canvas border border-hairline rounded-xl text-sm">
                    <div>
                      <p className="font-semibold text-loam">{rate.market_name}</p>
                      <p className="text-xs text-muted">{rate.crop_type} ({rate.district})</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-canopy num-tabular flex items-center justify-end">
                        <IndianRupee className="w-3.5 h-3.5" strokeWidth={1.75} />{rate.modal_price}/kg
                      </p>
                      <p className="text-[11px] text-muted num-tabular">₹{rate.min_price}–₹{rate.max_price}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted italic py-2">
                Structured listing details and fraud scoring results appear automatically when you speak.
              </p>
            )}

            {executionStatus.status === 'created' && (
              <div className="p-4 bg-canopy-tint border border-canopy/20 rounded-xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-canopy">
                  <CheckCircle2 className="w-5 h-5 shrink-0" strokeWidth={1.75} />
                  <div>
                    <p className="font-semibold text-sm">Listed in Marketplace</p>
                    <p className="text-xs text-muted num-tabular">Listing ID: {executionStatus.listingId}</p>
                  </div>
                </div>
                <button
                  onClick={() => navigate('/farmer/inventory')}
                  className="btn-canopy px-4 py-2 text-xs gap-1.5 shrink-0"
                >
                  View Inventory <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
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
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-status-dispute font-semibold">
                {error}
              </div>
            )}
          </Card>

          {(audioPlaying || lastSpokenReply || transcript) && (
            <Card variant="oat" padding="sm" className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${audioPlaying ? 'bg-canopy text-white' : 'bg-surface border border-hairline text-canopy'}`}>
                  <Volume2 className="w-4 h-4" strokeWidth={1.75} />
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    {audioPlaying ? 'Speaking Confirmation (Speak to interrupt)' : 'Voice Reply'}
                  </p>
                  <p className="text-sm font-medium text-loam">
                    {lastSpokenReply || 'Audio stream ready'}
                  </p>
                </div>
              </div>
              <button
                onClick={reset}
                className="p-2 bg-surface hover:bg-canvas border border-hairline rounded-xl text-muted hover:text-loam transition-colors"
                title="Reset session"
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
