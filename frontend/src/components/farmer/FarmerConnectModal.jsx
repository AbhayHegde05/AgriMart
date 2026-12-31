// FarmerConnectModal - 1-to-1 Buyer-Farmer Chat & Audio/Video Call System with Intelligent Conversational Engine
import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  translateCrop,
  translateDistrict,
  translateDataValue,
  formatLocalizedNumber,
  localeForLanguage,
} from '../../lib/i18nData'
import { 
  MessageSquare, Phone, Video, Mic, MicOff, Volume2, VolumeX, 
  Send, X, CheckCheck, User, Star, MapPin, ShieldCheck, Sparkles, PhoneOff
} from 'lucide-react'

const CROP_PRICES = {
  tomato: { price: 28, unit: 'kg', grade: 'Grade A', district: 'Bangalore Urban' },
  potato: { price: 22, unit: 'kg', grade: 'Hassan Premium', district: 'Hassan' },
  onion: { price: 32, unit: 'kg', grade: 'Red Nashik', district: 'Hubli' },
  rice: { price: 44, unit: 'kg', grade: 'Sona Masoori', district: 'Mandya' },
  ragi: { price: 36, unit: 'kg', grade: 'Organic', district: 'Kolar' },
  chilli: { price: 84, unit: 'kg', grade: 'Byadgi Grade 1', district: 'Dharwad' },
  mango: { price: 95, unit: 'kg', grade: 'Alphonso', district: 'Kolar' },
  coconut: { price: 26, unit: 'piece', grade: 'Tiptur Tender', district: 'Tumkur' }
}

export default function FarmerConnectModal({ listing, farmer, onClose }) {
  const { t, i18n } = useTranslation(['buyer', 'common'])
  const { t: td } = useTranslation('data')
  const locale = localeForLanguage(i18n.language)
  const [activeTab, setActiveTab] = useState('chat') // 'chat' or 'call'
  const [messages, setMessages] = useState([])
  const [inputMessage, setInputMessage] = useState('')
  const [isCalling, setIsCalling] = useState(false)
  const [callDuration, setCallDuration] = useState(0)
  const [isMuted, setIsMuted] = useState(false)
  const [isSpeakerOn, setIsSpeakerOn] = useState(true)
  const [callTranscript, setCallTranscript] = useState('')
  const [isListeningMic, setIsListeningMic] = useState(false)
  
  const timerRef = useRef(null)
  const chatEndRef = useRef(null)
  const recognitionRef = useRef(null)
  const latestSpokenTextRef = useRef('')

  const farmerInfo = farmer || listing?.farmers || {
    full_name: 'Ramesh Gowda',
    district: listing?.district || 'Bangalore Urban',
    trust_score: 96,
    is_verified: true,
    phone: '+91 98450 12345'
  }

  const defaultCrop = translateCrop(td, listing?.crop_type || 'Tomato (Grade A)')

  useEffect(() => {
    setMessages([
      {
        id: 1,
        sender: 'farmer',
        textKey: 'connect.initialMessage',
        textParams: { name: farmerInfo.full_name },
        timeKey: 'connect.justNow'
      }
    ])
  }, [listing])

  const getUnitLabel = (unit) => (unit === 'kg' ? t('common:units.kg') : t('connect.unitPiece'))
  const getCropLabel = (cropKey) => translateCrop(td, cropKey)

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Call timer logic
  useEffect(() => {
    if (isCalling) {
      timerRef.current = setInterval(() => {
        setCallDuration(prev => prev + 1)
      }, 1000)
    } else {
      clearInterval(timerRef.current)
      setCallDuration(0)
    }
    return () => clearInterval(timerRef.current)
  }, [isCalling])

  // Speech Recognition for Chat Input (Auto-Send on Speak)
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (SpeechRecognition) {
      const rec = new SpeechRecognition()
      rec.continuous = false
      rec.interimResults = true
      rec.lang = localeForLanguage(i18n.language)

      rec.onresult = (e) => {
        const text = e.results[0][0].transcript
        setInputMessage(text)
        latestSpokenTextRef.current = text
      }

      rec.onend = () => {
        setIsListeningMic(false)
        if (latestSpokenTextRef.current.trim()) {
          handleSendMessage(latestSpokenTextRef.current)
          latestSpokenTextRef.current = ''
        }
      }

      rec.onerror = () => setIsListeningMic(false)
      recognitionRef.current = rec
    }
  }, [])

  const toggleMicInput = () => {
    if (!recognitionRef.current) {
      alert(t('connect.speechUnsupportedAlert'))
      return
    }
    if (isListeningMic) {
      recognitionRef.current.stop()
      setIsListeningMic(false)
    } else {
      setInputMessage('')
      latestSpokenTextRef.current = ''
      recognitionRef.current.start()
      setIsListeningMic(true)
    }
  }

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  // Intelligent Contextual Farmer Response Generator
  const generateFarmerResponse = (userText, intentHint) => {
    const text = (intentHint || userText).toLowerCase()
    
    // Detect Crop in user query
    let detectedCrop = 'tomato'
    let cropDisplayName = defaultCrop

    for (const key of Object.keys(CROP_PRICES)) {
      if (text.includes(key)) {
        detectedCrop = key
        cropDisplayName = getCropLabel(key)
        break
      }
    }

    const cropDetail = CROP_PRICES[detectedCrop] || { price: 28, unit: 'kg', grade: 'Grade A', district: farmerInfo.district }
    const unitLabel = getUnitLabel(cropDetail.unit)

    // Detect Quantity in user query (e.g. 100kg, 500, 50)
    const qtyMatch = text.match(/(\d+)\s*(kg|kilos|tons)?/)
    const qty = qtyMatch ? parseInt(qtyMatch[1], 10) : null

    if (qty) {
      const totalPrice = qty * cropDetail.price
      if (qty >= 500) {
        const discountedRate = cropDetail.price - 2
        const discountedTotal = qty * discountedRate
        return t('connect.responses.bulk', {
          qty: formatLocalizedNumber(qty, i18n.language),
          unit: unitLabel,
          crop: cropDisplayName,
          discount: formatLocalizedNumber(2, i18n.language),
          discountedRate: formatLocalizedNumber(discountedRate, i18n.language),
          total: formatLocalizedNumber(discountedTotal, i18n.language)
        })
      } else {
        return t('connect.responses.regular', {
          qty: formatLocalizedNumber(qty, i18n.language),
          unit: unitLabel,
          crop: cropDisplayName,
          grade: translateDataValue(td, 'grades', cropDetail.grade),
          price: formatLocalizedNumber(cropDetail.price, i18n.language),
          total: formatLocalizedNumber(totalPrice, i18n.language),
          district: translateDistrict(td, cropDetail.district)
        })
      }
    }

    if (text.includes('price') || text.includes('rate') || text.includes('cost') || text.includes('sell')) {
      return t('connect.responses.price', {
        crop: cropDisplayName,
        grade: translateDataValue(td, 'grades', cropDetail.grade),
        price: formatLocalizedNumber(cropDetail.price, i18n.language),
        unit: unitLabel,
        discount: formatLocalizedNumber(2, i18n.language)
      })
    }

    if (text.includes('photo') || text.includes('picture') || text.includes('image')) {
      return t('connect.responses.photo', { crop: cropDisplayName })
    }

    if (text.includes('delivery') || text.includes('transport') || text.includes('ship') || text.includes('time')) {
      return t('connect.responses.delivery')
    }

    return t('connect.responses.fallback', {
      crop: cropDisplayName,
      district: translateDistrict(td, cropDetail.district),
    })
  }

  const handleSendMessage = (textToSend, intentHint) => {
    const text = textToSend || inputMessage
    if (!text.trim()) return

    const userMsg = {
      id: Date.now(),
      sender: 'buyer',
      text: text.trim(),
      time: new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    }

    setMessages(prev => [...prev, userMsg])
    setInputMessage('')

    // Generate accurate farmer response
    setTimeout(() => {
      const reply = generateFarmerResponse(text, intentHint)

      const farmerReply = {
        id: Date.now() + 1,
        sender: 'farmer',
        text: reply,
        time: new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
      }
      setMessages(prev => [...prev, farmerReply])

      // Speak response using browser speech synth if speaker enabled
      if (window.speechSynthesis && isSpeakerOn) {
        window.speechSynthesis.cancel()
        const synth = new SpeechSynthesisUtterance(reply)
        synth.rate = 0.95
        window.speechSynthesis.speak(synth)
      }
    }, 600)
  }

  const startVoiceCall = () => {
    setActiveTab('call')
    setIsCalling(true)
    const greeting = t('connect.callGreeting', { name: farmerInfo.full_name, crop: defaultCrop })
    setCallTranscript(greeting)

    if (window.speechSynthesis) {
      window.speechSynthesis.cancel()
      const utterance = new SpeechSynthesisUtterance(greeting)
      utterance.rate = 0.9
      window.speechSynthesis.speak(utterance)
    }
  }

  const endCall = () => {
    setIsCalling(false)
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel()
    }
    setActiveTab('chat')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-loam/45 p-4">
      <div className="bg-surface rounded-2xl max-w-xl w-full h-[620px] shadow-plane-2 flex flex-col overflow-hidden border border-hairline">
        {/* Header */}
        <div className="p-4 bg-canopy text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-10 h-10 bg-white/15 rounded-xl flex items-center justify-center font-semibold text-base">
                {farmerInfo.full_name.charAt(0)}
              </div>
              <span className="w-3 h-3 bg-emerald-400 border-2 border-canopy rounded-full absolute -bottom-0.5 -right-0.5" />
            </div>

            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold text-base leading-tight">{farmerInfo.full_name}</h3>
                <span className="px-2 py-0.5 bg-white/15 text-white text-[10px] font-semibold rounded-full">
                  {t('common:defaults.verifiedFarmer')}
                </span>
              </div>
              <p className="text-xs text-white/80 flex items-center gap-2 mt-0.5">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" strokeWidth={1.75} /> {translateDistrict(td, farmerInfo.district)}
                </span>
                <span className="inline-flex items-center gap-1 num-tabular">
                  <Star className="w-3 h-3 fill-current" strokeWidth={1.75} /> {t('connect.trustScore', { score: farmerInfo.trust_score })}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isCalling ? (
              <button
                onClick={startVoiceCall}
                className="px-3 py-2 bg-surface text-canopy hover:bg-oat font-semibold rounded-xl transition-colors flex items-center gap-1.5 text-xs"
              >
                <Phone className="w-3.5 h-3.5" strokeWidth={1.75} /> {t('connect.directCall')}
              </button>
            ) : (
              <span className="px-3 py-1 bg-terracotta text-white rounded-full text-xs num-tabular font-semibold">
                {t('connect.live', { time: formatTimer(callDuration) })}
              </span>
            )}

            <button
              onClick={() => { endCall(); onClose() }}
              className="p-2 text-white/80 hover:text-white rounded-xl"
            >
              <X className="w-5 h-5" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-hairline bg-oat">
          <button
            onClick={() => setActiveTab('chat')}
            className={`flex-1 py-3 text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'chat'
                ? 'bg-surface text-canopy border-b-2 border-canopy'
                : 'text-muted hover:text-loam'
            }`}
          >
            <MessageSquare className="w-4 h-4" strokeWidth={1.75} /> {t('connect.tabs.chat')}
          </button>
          <button
            onClick={() => { if (!isCalling) startVoiceCall(); else setActiveTab('call'); }}
            className={`flex-1 py-3 text-xs font-semibold transition-all flex items-center justify-center gap-2 ${
              activeTab === 'call'
                ? 'bg-surface text-canopy border-b-2 border-canopy'
                : 'text-muted hover:text-loam'
            }`}
          >
            <Phone className="w-4 h-4" strokeWidth={1.75} /> {t('connect.tabs.call')} {isCalling && `(${formatTimer(callDuration)})`}
          </button>
        </div>

        {/* Content Area */}
        {activeTab === 'chat' ? (
          <div className="flex-1 flex flex-col justify-between p-4 bg-canvas overflow-hidden">
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.sender === 'buyer' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[80%] rounded-2xl p-3.5 text-xs space-y-1 ${
                      msg.sender === 'buyer'
                        ? 'bg-canopy text-white rounded-br-none'
                        : 'bg-surface border border-hairline text-loam rounded-bl-none shadow-plane-1'
                    }`}
                  >
                    <p className="leading-relaxed">{msg.textKey ? t(msg.textKey, msg.textParams) : msg.text}</p>
                    <span className={`text-[10px] block text-right num-tabular ${msg.sender === 'buyer' ? 'text-white/75' : 'text-muted'}`}>
                      {msg.timeKey ? t(msg.timeKey) : msg.time}
                    </span>
                  </div>
                </div>
              ))}
              <div ref={chatEndRef} />
            </div>

            {/* Quick Action Preset Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto py-2 border-t border-hairline">
              <button
                onClick={() => handleSendMessage(t('connect.quickActions.tomatoMessage'), '100kg tomato price')}
                className="px-3 py-1 bg-surface hover:bg-canopy-tint border border-hairline text-loam rounded-full text-[11px] font-semibold whitespace-nowrap"
              >
                {t('connect.quickActions.tomatoPrice')}
              </button>
              <button
                onClick={() => handleSendMessage(t('connect.quickActions.potatoMessage'), '100kg potato price')}
                className="px-3 py-1 bg-surface hover:bg-canopy-tint border border-hairline text-loam rounded-full text-[11px] font-semibold whitespace-nowrap"
              >
                {t('connect.quickActions.potatoPrice')}
              </button>
              <button
                onClick={() => handleSendMessage(t('connect.quickActions.dispatchMessage'), 'delivery time')}
                className="px-3 py-1 bg-surface hover:bg-canopy-tint border border-hairline text-loam rounded-full text-[11px] font-semibold whitespace-nowrap"
              >
                {t('connect.quickActions.dispatchTimeline')}
              </button>
            </div>

            {/* Message Input Box with Mic Auto-Send */}
            <div className="flex items-center gap-2 pt-2 border-t border-hairline">
              <button
                onClick={toggleMicInput}
                className={`p-2.5 rounded-xl transition-colors border ${
                  isListeningMic ? 'bg-status-dispute text-white border-status-dispute' : 'bg-surface text-canopy border-hairline hover:bg-oat'
                }`}
                title={t('connect.speakMessage')}
              >
                {isListeningMic ? <MicOff className="w-4 h-4" strokeWidth={1.75} /> : <Mic className="w-4 h-4" strokeWidth={1.75} />}
              </button>

              <input
                type="text"
                value={inputMessage}
                onChange={(e) => setInputMessage(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                placeholder={isListeningMic ? t('connect.listeningPlaceholder') : t('connect.inputPlaceholder', { name: farmerInfo.full_name })}
                className="flex-1 px-3.5 py-2.5 bg-surface border border-hairline rounded-xl text-xs text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
              />
              <button
                onClick={() => handleSendMessage()}
                className="p-2.5 bg-canopy hover:bg-canopy-hover text-white rounded-xl transition-colors shrink-0"
              >
                <Send className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
          </div>
        ) : (
          /* Call Interface */
          <div className="flex-1 bg-canvas text-loam p-8 flex flex-col justify-between items-center text-center relative overflow-hidden">
            <div className="space-y-4">
              <div className="w-24 h-24 bg-canopy-tint border border-canopy/20 rounded-full flex items-center justify-center mx-auto shadow-plane-1">
                <User className="w-11 h-11 text-canopy" strokeWidth={1.75} />
              </div>
              <div>
                <h3 className="font-display text-2xl font-semibold text-loam">{farmerInfo.full_name}</h3>
                <p className="text-xs text-muted mt-0.5">{t('connect.call.verifiedSupplier', { district: translateDistrict(td, farmerInfo.district) })}</p>
                <span className="inline-flex items-center gap-1.5 mt-3 px-3 py-1 bg-canopy-tint text-canopy border border-canopy/20 rounded-full text-xs font-mono font-medium num-tabular">
                  <span className={`w-1.5 h-1.5 rounded-full ${isCalling ? 'bg-status-verified' : 'bg-terracotta'}`} />
                  {isCalling ? t('connect.call.connected', { time: formatTimer(callDuration) }) : t('connect.call.connecting')}
                </span>
              </div>
            </div>

            {/* Audio Waveform Indicator */}
            <div className="flex items-center gap-1.5 h-12" aria-hidden="true">
              {[40, 70, 30, 90, 60, 100, 50, 80, 40, 75, 95, 30].map((h, i) => (
                <div
                  key={i}
                  className={`w-1.5 bg-canopy rounded-full transition-all duration-300 ${isCalling ? 'voice-wave-bar' : 'opacity-40'}`}
                  style={{ height: `${isCalling ? h : 18}%`, animationDelay: `${i * 75}ms` }}
                />
              ))}
            </div>

            <p className="text-xs text-muted italic max-w-md bg-surface px-4 py-3 rounded-xl border border-hairline shadow-plane-1">
              "{callTranscript}"
            </p>

            {/* Call Action Bar */}
            <div className="flex items-center gap-5">
              <button
                onClick={() => setIsMuted(!isMuted)}
                aria-label={isMuted ? t('connect.call.unmuteMic') : t('connect.call.muteMic')}
                className={`p-3.5 rounded-xl border transition-colors ${
                  isMuted
                    ? 'bg-status-dispute/10 text-status-dispute border-status-dispute/30'
                    : 'bg-surface text-loam border-hairline hover:bg-oat'
                }`}
              >
                {isMuted ? <MicOff className="w-5 h-5" strokeWidth={1.75} /> : <Mic className="w-5 h-5" strokeWidth={1.75} />}
              </button>

              <button
                onClick={endCall}
                aria-label={t('connect.call.endCall')}
                className="p-4 bg-status-dispute hover:bg-status-dispute/90 text-white rounded-full shadow-plane-2 transition-colors"
              >
                <PhoneOff className="w-6 h-6" strokeWidth={1.75} />
              </button>

              <button
                onClick={() => setIsSpeakerOn(!isSpeakerOn)}
                aria-label={isSpeakerOn ? t('connect.call.muteSpeaker') : t('connect.call.unmuteSpeaker')}
                className={`p-3.5 rounded-xl border transition-colors ${
                  isSpeakerOn
                    ? 'bg-canopy text-white border-canopy'
                    : 'bg-surface text-loam border-hairline hover:bg-oat'
                }`}
              >
                {isSpeakerOn ? <Volume2 className="w-5 h-5" strokeWidth={1.75} /> : <VolumeX className="w-5 h-5" strokeWidth={1.75} />}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
