// KisanVaniAgent — Real-Time 4-Agent Multilingual Voice Pipeline UI
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import {
  Mic, MicOff, Loader2, CheckCircle, AlertTriangle, RotateCcw,
  Volume2, Languages, Sparkles, Sprout, ShieldCheck, Wifi, WifiOff,
  Lightbulb, ArrowRight, IndianRupee
} from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'
import { useKisanVaniAgent } from '../../hooks/useKisanVaniAgent'
import { Card } from '../../components/ui'

const LANGUAGES = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'hi', name: 'Hindi', native: 'हिंदी' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
]

const SAMPLE_PROMPTS = [
  { label: 'Tomatoes (EN)', text: 'I want to sell 20 kg of tomatoes, 20 rs per kg in Bangalore', lang: 'en' },
  { label: 'Rice Quintal (EN)', text: '5 quintal rice at 44 rupees per kg in Mysore', lang: 'en' },
  { label: 'प्याज (HI)', text: 'मेरे पास 5 क्विंटल प्याज 30 रुपये प्रति किलो मैसूर में है', lang: 'hi' },
  { label: 'ಟೊಮ್ಯಾಟೊ (KN)', text: 'ನನ್ನ ಬಳಿ 200 ಕಿಲೋ ಟೊಮ್ಯಾಟೊ 28 ರೂಪಾಯಿ ಬೆಂಗಳೂರಿನಲ್ಲಿ ಇದೆ', lang: 'kn' },
  { label: 'APMC Rate Check', text: 'What is the market price of Tomato in Bangalore?', lang: 'en' },
]

const PIPELINE_STEPS = [
  { key: 'listening', labelKey: 'kisanvani.listening', fallback: 'Listening...' },
  { key: 'translating', labelKey: 'kisanvani.translating', fallback: 'Hearing & Translating' },
  { key: 'creating', labelKey: 'kisanvani.creating_listing', fallback: 'Creating Listing...' },
  { key: 'created', labelKey: 'kisanvani.published', fallback: 'Published to Marketplace!' },
]

function getStepIndex(status) {
  if (status === 'listening') return 0
  if (status === 'translating') return 1
  if (status === 'creating') return 2
  if (['created', 'flagged', 'market_rates'].includes(status)) return 3
  return -1
}

export default function KisanVaniAgent() {
  const { t } = useTranslation('farmer')
  const navigate = useNavigate()
  const { user, profile } = useAuth()

  const [selectedLanguage, setSelectedLanguage] = useState('en')
  const [manualText, setManualText] = useState('')

  const {
    connected,
    offlineMode,
    recording,
    processing,
    transcriptNative,
    transcriptEnglish,
    detectedLanguage,
    intent,
    executionStatus,
    audioPlaying,
    lastAudioReplyText,
    error,
    startRecording,
    stopRecording,
    sendTextPrompt,
    reset,
    reconnect,
  } = useKisanVaniAgent({
    selectedLanguage,
    userId: user?.id,
    farmerDistrict: profile?.district || 'Bangalore Urban',
  })

  const activeStepIdx = getStepIndex(executionStatus.status)
  const payload = intent?.payload || {}

  const handleManualSubmit = (e) => {
    e?.preventDefault()
    if (!manualText.trim()) return
    sendTextPrompt(manualText, selectedLanguage)
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="relative overflow-hidden bg-gradient-to-r from-amber-600 via-yellow-600 to-amber-700 text-white rounded-3xl p-8 shadow-xl">
        <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="space-y-2 text-center md:text-left">
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
              <span className="inline-flex items-center gap-2 px-3.5 py-1 bg-white/20 backdrop-blur-md rounded-full text-xs font-bold uppercase tracking-wider text-amber-100">
                <Sparkles className="w-3.5 h-3.5 text-yellow-300" /> KisanVani 4-Agent Real-Time Voice
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold ${
                  connected
                    ? 'bg-emerald-500/30 text-emerald-100 border border-emerald-300/40'
                    : 'bg-slate-900/40 text-amber-100 border border-white/20'
                }`}
              >
                {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
                {connected ? 'Live WebSocket Active' : 'Offline Fallback Mode'}
              </span>
            </div>

            <h1 className="text-3xl font-black">{t('kisanVani.title', 'KisanVani - Voice Listing')}</h1>
            <p className="text-amber-100 text-sm max-w-xl">
              Speak naturally in Kannada, Hindi, or English. Watch live transcription &amp; translation, automatic fraud check, RLS-secured marketplace publishing, and instant voice confirmation.
            </p>
          </div>

          <div className="bg-black/20 backdrop-blur-md p-2 rounded-2xl border border-white/20 flex gap-2">
            {LANGUAGES.map((lang) => (
              <button
                key={lang.code}
                onClick={() => setSelectedLanguage(lang.code)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  selectedLanguage === lang.code
                    ? 'bg-white text-amber-900 shadow-md scale-105'
                    : 'text-amber-100 hover:bg-white/10'
                }`}
              >
                {lang.native}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Offline Banner */}
      {offlineMode && !connected && (
        <div className="flex items-center justify-between gap-4 px-5 py-3 bg-amber-50 border border-amber-200 rounded-2xl text-amber-900 text-xs font-semibold">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Offline mode active — using local/REST voice fallback until WebSocket reconnects.</span>
          </div>
          <button
            onClick={reconnect}
            className="px-3 py-1 bg-amber-600 text-white rounded-xl hover:bg-amber-700 transition-colors"
          >
            Reconnect
          </button>
        </div>
      )}

      {/* Execution Pipeline Stepper */}
      <Card className="p-5 bg-white border border-gray-200 rounded-3xl shadow-sm">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {PIPELINE_STEPS.map((step, idx) => {
            const isActive = activeStepIdx === idx
            const isDone = activeStepIdx > idx || (idx === 3 && executionStatus.status === 'created')
            return (
              <div
                key={step.key}
                className={`flex items-center gap-3 p-3 rounded-2xl border transition-all ${
                  isDone
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : isActive
                    ? 'bg-amber-50 border-amber-300 text-amber-900 shadow-sm'
                    : 'bg-gray-50 border-gray-100 text-gray-400'
                }`}
              >
                <div
                  className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                    isDone
                      ? 'bg-emerald-600 text-white'
                      : isActive
                      ? 'bg-amber-500 text-white animate-pulse'
                      : 'bg-gray-200 text-gray-500'
                  }`}
                >
                  {isDone ? '✓' : idx + 1}
                </div>
                <span className="text-xs font-bold leading-tight">{t(step.labelKey, step.fallback)}</span>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Main Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Mic & Input */}
        <Card className="lg:col-span-5 p-6 bg-white border border-gray-200 rounded-3xl shadow-sm space-y-6 text-center">
          <div className="relative py-2">
            <button
              onClick={recording ? stopRecording : startRecording}
              disabled={processing}
              aria-label={recording ? 'Stop voice recording' : 'Start voice recording'}
              className={`w-28 h-28 mx-auto rounded-full flex items-center justify-center transition-all duration-300 ${
                recording
                  ? 'bg-red-500 text-white shadow-[0_0_0_12px_rgba(239,68,68,0.2)] animate-pulse'
                  : 'bg-gradient-to-br from-amber-500 to-yellow-600 hover:from-amber-600 hover:to-yellow-700 text-white shadow-xl shadow-amber-500/20 hover:scale-105 active:scale-95'
              }`}
            >
              {processing ? (
                <Loader2 className="w-12 h-12 animate-spin" />
              ) : recording ? (
                <MicOff className="w-12 h-12" />
              ) : (
                <Mic className="w-12 h-12" />
              )}
            </button>

            <p className="mt-3 text-xs font-bold text-gray-500">
              {recording
                ? t('kisanvani.listening', 'Listening... Speak crop, qty & price')
                : processing
                ? t('kisanVani.processing', 'Processing via 4-agent pipeline...')
                : 'Tap mic to speak in Kannada, Hindi, or English'}
            </p>
          </div>

          {/* Typed / Simulated Voice Prompt */}
          <form onSubmit={handleManualSubmit} className="pt-4 border-t border-gray-100 text-left space-y-2">
            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider">
              Or Type / Test Voice Command
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder="e.g. I want to sell 20 kg of tomatoes, 20 rs per kg"
                className="flex-1 px-3.5 py-2.5 border border-gray-300 rounded-2xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="submit"
                disabled={processing || !manualText.trim()}
                className="px-4 py-2.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold rounded-2xl text-sm transition-all shrink-0"
              >
                Run
              </button>
            </div>
          </form>

          {/* Quick Sample Phrases */}
          <div className="pt-2 text-left">
            <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 flex items-center gap-1">
              <Lightbulb className="w-3.5 h-3.5 text-amber-500" /> 1-Click Multilingual Tests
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
                  className="px-3 py-1.5 bg-gray-50 hover:bg-amber-50 border border-gray-200 hover:border-amber-300 rounded-xl text-xs font-semibold text-gray-700 transition-all text-left"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>
        </Card>

        {/* Right: Live Transcript + Action Card + Voice Reply */}
        <div className="lg:col-span-7 space-y-5">
          {/* Side-by-Side Live Transcript Panel (Agent 1) */}
          <Card className="p-6 bg-white border border-gray-200 rounded-3xl shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-700">
                <Languages className="w-4 h-4" />
                Live Hearing &amp; English Translation
              </div>
              {detectedLanguage && (
                <span className="px-2.5 py-0.5 bg-amber-100 text-amber-800 rounded-full text-[11px] font-bold uppercase">
                  {detectedLanguage}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-4 bg-amber-50/60 border border-amber-200 rounded-2xl min-h-[88px]">
                <p className="text-[10px] font-bold uppercase text-amber-700 mb-1">Native Script</p>
                <p className="text-sm font-semibold text-gray-900">
                  {transcriptNative || <span className="text-gray-400 italic">Waiting for speech...</span>}
                </p>
              </div>
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl min-h-[88px]">
                <p className="text-[10px] font-bold uppercase text-slate-600 mb-1">English Translation</p>
                <p className="text-sm font-semibold text-gray-900">
                  {transcriptEnglish || <span className="text-gray-400 italic">Live translation appears here...</span>}
                </p>
              </div>
            </div>
          </Card>

          {/* Extracted Action Card (Agent 2 + Agent 3) */}
          <Card className="p-6 bg-white border border-gray-200 rounded-3xl shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-wider text-gray-600 flex items-center gap-2">
                <Sprout className="w-4 h-4 text-emerald-600" />
                Extracted Action &amp; Guardrails
              </h3>
              {executionStatus.riskLevel && (
                <span
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold ${
                    executionStatus.riskLevel === 'HIGH'
                      ? 'bg-red-100 text-red-700'
                      : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {t('kisanvani.fraud_check', 'Fraud Check')}: {executionStatus.riskLevel} ({executionStatus.fraudScore ?? 0})
                </span>
              )}
            </div>

            {intent?.action === 'create_produce_listing' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100">
                  <p className="text-[10px] text-gray-400 font-bold uppercase">Crop</p>
                  <p className="text-lg font-black text-gray-900 mt-0.5">{payload.crop_type}</p>
                </div>
                <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100">
                  <p className="text-[10px] text-gray-400 font-bold uppercase">Quantity</p>
                  <p className="text-lg font-black text-gray-900 mt-0.5">{payload.quantity_kg} kg</p>
                </div>
                <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100">
                  <p className="text-[10px] text-gray-400 font-bold uppercase">Price</p>
                  <p className="text-lg font-black text-emerald-700 mt-0.5">₹{payload.price_per_kg}/kg</p>
                </div>
                <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100">
                  <p className="text-[10px] text-gray-400 font-bold uppercase">District</p>
                  <p className="text-lg font-black text-gray-900 mt-0.5">{payload.district}</p>
                </div>
              </div>
            )}

            {intent?.action === 'check_market_price' && executionStatus.marketRates && (
              <div className="space-y-2">
                {executionStatus.marketRates.map((rate, i) => (
                  <div key={i} className="flex items-center justify-between p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-sm">
                    <div>
                      <p className="font-bold text-gray-900">{rate.market_name}</p>
                      <p className="text-xs text-gray-500">{rate.crop_type} • {rate.district}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-black text-emerald-700 flex items-center justify-end">
                        <IndianRupee className="w-3.5 h-3.5" />{rate.modal_price}/kg
                      </p>
                      <p className="text-[11px] text-gray-500">Range: ₹{rate.min_price}–₹{rate.max_price}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!intent && (
              <p className="text-sm text-gray-400 italic py-2">
                Speak or run a sample command to see extracted crop, normalized kg quantity, price, and fraud guardrail result.
              </p>
            )}

            {/* Status Feedback Banner */}
            {executionStatus.status === 'created' && (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 text-emerald-900">
                  <CheckCircle className="w-6 h-6 text-emerald-600 shrink-0" />
                  <div>
                    <p className="font-black text-sm">{t('kisanvani.published', 'Published to Marketplace!')}</p>
                    <p className="text-xs text-emerald-700">Listing ID: {executionStatus.listingId}</p>
                  </div>
                </div>
                <button
                  onClick={() => navigate('/farmer/inventory')}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-1.5 shrink-0"
                >
                  View Inventory <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {(executionStatus.status === 'flagged' || executionStatus.status === 'clarify' || executionStatus.status === 'error') && (
              <div className="p-4 bg-amber-50 border border-amber-200 rounded-2xl flex items-center gap-3 text-amber-900 text-sm">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                <span>{executionStatus.message}</span>
              </div>
            )}

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-2xl text-xs text-red-700 font-semibold">
                {error}
              </div>
            )}
          </Card>

          {/* Voice Reply Card (Agent 4) */}
          {lastAudioReplyText && (
            <Card className="p-4 bg-slate-900 text-white rounded-3xl flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center ${audioPlaying ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500 text-slate-950'}`}>
                  <Volume2 className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
                    KisanVani Voice Reply {audioPlaying ? '(Speaking...)' : ''}
                  </p>
                  <p className="text-sm font-medium text-slate-100">{lastAudioReplyText}</p>
                </div>
              </div>
              <button
                onClick={reset}
                className="p-2.5 bg-slate-800 hover:bg-slate-700 rounded-xl text-slate-300 transition-colors"
                title="Reset session"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </Card>
          )}
        </div>
      </div>
    </div>
  )
}
