// Speech recognition and local answers stay in the browser.
import { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { API_BASE } from '../../lib/api'
import { supabase } from '../../lib/supabaseClient'
import { localeForLanguage } from '../../lib/i18nData'
import { 
  Sparkles, Mic, MicOff, Volume2, VolumeX, Bot, 
  Send, X, Loader2
} from 'lucide-react'

export default function AgriGeminiVoiceAssistant({ userRole = 'farmer' }) {
  const { t, i18n } = useTranslation(['buyer', 'common'])
  const [isOpen, setIsOpen] = useState(false)
  const [isListening, setIsListening] = useState(false)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [loading, setLoading] = useState(false)
  const [transcript, setTranscript] = useState('')
  const [messages, setMessages] = useState([
    {
      role: 'model',
      textKey: userRole === 'farmer' ? 'assistant.welcome.farmer' : 'assistant.welcome.buyer'
    }
  ])

  const getMessageText = (msg) => (msg.textKey ? t(msg.textKey) : msg.text)
  const [inputQuery, setInputQuery] = useState('')
  
  const recognitionRef = useRef(null)
  const chatEndRef = useRef(null)
  const latestSpokenRef = useRef('')

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  // Initialize Speech Recognition with Auto-Send
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition()
      recognition.continuous = false
      recognition.interimResults = true
      recognition.lang = localeForLanguage(i18n.language)
      recognition.maxAlternatives = 3

      recognition.onresult = (event) => {
        const text = event.results[0][0].transcript
        const confidence = event.results[0][0].confidence
        setTranscript(text)
        setInputQuery(text)
        latestSpokenRef.current = text
        console.log('Voice recognized:', text, 'Confidence:', confidence)
      }

      recognition.onend = () => {
        setIsListening(false)
        const spokenText = latestSpokenRef.current
        if (spokenText && spokenText.trim().length > 2) {
          handleSendQuery(spokenText)
          latestSpokenRef.current = ''
        }
      }

      recognition.onerror = (event) => {
        console.warn('Speech recognition error:', event.error)
        setIsListening(false)
        if (event.error === 'not-allowed') {
          alert(t('assistant.alerts.micDenied'))
        } else if (event.error === 'no-speech') {
          // No speech detected, just reset
          setTranscript('')
        }
      }

      recognition.onstart = () => {
        setIsListening(true)
        setTranscript('')
      }

      recognitionRef.current = recognition
    } else {
      console.warn('Speech recognition not supported in this browser')
    }
  }, [i18n.language])

  const toggleListening = () => {
    if (!recognitionRef.current) {
      alert(t('assistant.alerts.browserUnsupported'))
      return
    }

    if (isListening) {
      try {
        recognitionRef.current.stop()
        setIsListening(false)
      } catch (e) {
        console.warn('Error stopping recognition:', e)
        setIsListening(false)
      }
    } else {
      setTranscript('')
      setInputQuery('')
      latestSpokenRef.current = ''
      try {
        recognitionRef.current.start()
        setIsListening(true)
      } catch (e) {
        console.error('Error starting recognition:', e)
        alert(t('assistant.alerts.micStartFailed'))
      }
    }
  }

  // Fast Local Intent Engine for precise AgriMart specific queries
  const getAgriMartSmartAnswer = (query) => {
    const q = query.toLowerCase()

    if (q.includes('cheapest tomato') || (q.includes('tomato') && (q.includes('cheap') || q.includes('price') || q.includes('rate')))) {
      return t('assistant.answers.cheapestTomato')
    }
    if (q.includes('potato') && (q.includes('cheap') || q.includes('price') || q.includes('100kg') || q.includes('rate'))) {
      return t('assistant.answers.potato')
    }
    if (q.includes('which farmer') || q.includes('farmer name') || q.includes('who sells') || q.includes('farmer can i get')) {
      if (q.includes('tomato')) {
        return t('assistant.answers.farmerTomato')
      } else if (q.includes('onion')) {
        return t('assistant.answers.farmerOnion')
      } else if (q.includes('rice')) {
        return t('assistant.answers.farmerRice')
      }
      return t('assistant.answers.farmerGeneric')
    }
    if (q.includes('escrow') || q.includes('payment') || q.includes('payout')) {
      return t('assistant.answers.escrow')
    }
    if (q.includes('kisan') || q.includes('voice') || q.includes('speak')) {
      return t('assistant.answers.kisanVani')
    }
    if (q.includes('pool') || q.includes('group')) {
      return t('assistant.answers.pool')
    }

    return null
  }

  const handleSendQuery = async (queryText, displayText) => {
    const query = queryText || inputQuery
    if (!query.trim() || loading) return
    const shownQuery = displayText || query

    const userMsg = { role: 'user', text: shownQuery }
    setMessages(prev => [...prev, userMsg])
    setInputQuery('')
    setTranscript('')
    setLoading(true)

    // Check fast local AgriMart Intent Engine first
    const smartLocalAnswer = getAgriMartSmartAnswer(query)

    if (smartLocalAnswer) {
      setTimeout(() => {
        const modelMsg = { role: 'model', text: smartLocalAnswer }
        setMessages(prev => [...prev, modelMsg])
        speakText(smartLocalAnswer)
        setLoading(false)
      }, 400)
      return
    }

    // FastAPI owns the provider request. Demo sessions keep the local fallback.
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 8000)
    try {
      const { data: { session } } = await supabase.auth.getSession()
      let aiResponseText = ''
      if (session?.access_token) {
        const response = await fetch(`${API_BASE}/chatbot/assistant`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`
          },
          body: JSON.stringify({ query }),
          signal: controller.signal
        })
        if (response.ok) {
          const data = await response.json()
          aiResponseText = data.answer || ''
        }
      }

      if (!aiResponseText || aiResponseText.length < 10) {
        aiResponseText = t('assistant.fallbacks.general', { query: shownQuery })
      }

      const modelMsg = { role: 'model', text: aiResponseText }
      setMessages(prev => [...prev, modelMsg])
      speakText(aiResponseText)
    } catch (err) {
      console.warn('Assistant unavailable, using fallback:', err.message)
      const fallbackText = t('assistant.fallbacks.offline', { query: shownQuery })
      setMessages(prev => [...prev, { role: 'model', text: fallbackText }])
      speakText(fallbackText)
    } finally {
      clearTimeout(timeoutId)
      setLoading(false)
    }
  }

  const speakText = (text) => {
    if (!window.speechSynthesis) {
      console.warn('Speech synthesis not supported')
      return
    }
    try {
      window.speechSynthesis.cancel()

      const utterance = new SpeechSynthesisUtterance(text)
      utterance.lang = localeForLanguage(i18n.language)
      utterance.rate = 1.0
      utterance.pitch = 1.0
      utterance.volume = 1.0
      
      utterance.onstart = () => setIsSpeaking(true)
      utterance.onend = () => setIsSpeaking(false)
      utterance.onerror = (e) => {
        console.warn('Speech synthesis error:', e)
        setIsSpeaking(false)
      }

      window.speechSynthesis.speak(utterance)
    } catch (e) {
      console.error('Speech synthesis failed:', e)
      setIsSpeaking(false)
    }
  }

  const stopSpeaking = () => {
    if (window.speechSynthesis) {
      window.speechSynthesis.cancel()
      setIsSpeaking(false)
    }
  }

  return (
    <>
      {/* Floating Toggle Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="fixed bottom-6 right-6 z-40 px-4 py-3 bg-canopy hover:bg-canopy-hover text-white rounded-full shadow-plane-2 transition-all duration-200 ease-tactile flex items-center gap-2 border border-canopy"
      >
        <Bot className="w-5 h-5" strokeWidth={1.75} />
        <span className="hidden sm:inline font-semibold text-xs tracking-wide">{t('assistant.title')}</span>
      </button>

      {/* Main AI Assistant Drawer */}
      {isOpen && (
        <div className="fixed inset-y-0 right-0 z-50 w-full sm:w-[420px] bg-surface text-loam shadow-plane-2 border-l border-hairline flex flex-col justify-between overflow-hidden">
          {/* Top Header */}
          <div className="p-4 bg-oat border-b border-hairline flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-canopy-tint rounded-xl flex items-center justify-center border border-canopy/15">
                <Bot className="w-5 h-5 text-canopy" strokeWidth={1.75} />
              </div>
              <div>
                <h3 className="font-semibold text-sm text-loam">{t('assistant.title')}</h3>
                <p className="text-[11px] text-muted">{t('assistant.subtitle')}</p>
              </div>
            </div>

            <button onClick={() => setIsOpen(false)} aria-label={t('common:actions.close')} className="p-2 text-muted hover:text-loam rounded-xl hover:bg-surface">
              <X className="w-5 h-5" strokeWidth={1.75} />
            </button>
          </div>

          {/* Voice Mic Controls */}
          <div className="p-5 bg-canvas border-b border-hairline text-center space-y-3">
            <div className="relative inline-block">
              <button
                onClick={toggleListening}
                className={`relative w-16 h-16 rounded-full flex items-center justify-center shadow-plane-1 transition-all duration-200 ${
                  isListening
                    ? 'bg-status-dispute text-white'
                    : 'bg-canopy hover:bg-canopy-hover text-white'
                }`}
              >
                {isListening ? <MicOff className="w-7 h-7" strokeWidth={1.75} /> : <Mic className="w-7 h-7" strokeWidth={1.75} />}
              </button>
            </div>

            <div className="space-y-1">
              <p className="text-xs font-semibold text-canopy">
                {isListening ? t('assistant.listening') : t('assistant.tapToSpeak')}
              </p>
              {transcript && (
                <p className="text-xs text-muted italic max-w-xs mx-auto">"{transcript}"</p>
              )}
            </div>

            {isSpeaking && (
              <button
                onClick={stopSpeaking}
                className="inline-flex items-center gap-1.5 px-3 py-1 bg-terracotta-tint text-terracotta rounded-full text-xs font-semibold border border-terracotta/25"
              >
                <VolumeX className="w-3.5 h-3.5" strokeWidth={1.75} /> {t('assistant.stopAudio')}
              </button>
            )}
          </div>

          {/* Quick Preset Questions Chips */}
          <div className="flex items-center gap-1.5 overflow-x-auto p-2.5 bg-oat/60 border-b border-hairline">
            <button
              onClick={() => handleSendQuery('where can I get the cheapest tomato price', t('assistant.quickPrompts.cheapestTomato'))}
              className="px-3 py-1 bg-surface hover:bg-canopy-tint border border-hairline text-loam rounded-full text-[11px] font-semibold whitespace-nowrap"
            >
              {t('assistant.quickPrompts.cheapestTomato')}
            </button>
            <button
              onClick={() => handleSendQuery('from which farmer can I get tomatoes', t('assistant.quickPrompts.farmerDetails'))}
              className="px-3 py-1 bg-surface hover:bg-canopy-tint border border-hairline text-loam rounded-full text-[11px] font-semibold whitespace-nowrap"
            >
              {t('assistant.quickPrompts.farmerDetails')}
            </button>
            <button
              onClick={() => handleSendQuery('how does escrow payment work', t('assistant.quickPrompts.escrowPayouts'))}
              className="px-3 py-1 bg-surface hover:bg-canopy-tint border border-hairline text-loam rounded-full text-[11px] font-semibold whitespace-nowrap"
            >
              {t('assistant.quickPrompts.escrowPayouts')}
            </button>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-canvas">
            {messages.map((msg, index) => (
              <div
                key={index}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl p-3.5 text-xs leading-relaxed space-y-1.5 ${
                    msg.role === 'user'
                      ? 'bg-canopy text-white rounded-br-none'
                      : 'bg-surface border border-hairline text-loam rounded-bl-none shadow-plane-1'
                  }`}
                >
                  <p>{getMessageText(msg)}</p>
                  {msg.role === 'model' && (
                    <button
                      onClick={() => speakText(getMessageText(msg))}
                      className="inline-flex items-center gap-1 text-[11px] text-canopy hover:underline font-semibold pt-0.5"
                    >
                      <Volume2 className="w-3.5 h-3.5" strokeWidth={1.75} /> {t('assistant.readAloud')}
                    </button>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2 text-canopy text-xs font-semibold p-2">
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                <span>{t('assistant.checking')}</span>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Text Input Footer */}
          <div className="p-3 bg-surface border-t border-hairline flex items-center gap-2">
            <input
              type="text"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSendQuery()}
              placeholder={t('assistant.placeholder')}
              className="flex-1 px-3.5 py-2.5 bg-canvas border border-hairline rounded-xl text-xs text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
            />
            <button
              onClick={() => handleSendQuery()}
              className="p-2.5 bg-canopy hover:bg-canopy-hover text-white rounded-xl transition-colors"
            >
              <Send className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}
    </>
  )
}
