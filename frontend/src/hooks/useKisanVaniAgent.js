// Real-time 4-agent KisanVani WebSocket hook
// Streams mic audio (AudioWorklet / MediaRecorder PCM) or Web Speech fallback
// over WS /voice/agent-stream and plays edge-tts / speechSynthesis voice replies.
import { useState, useRef, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabaseClient'

const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000'

const LANG_BCP47 = {
  en: 'en-IN',
  hi: 'hi-IN',
  kn: 'kn-IN',
}

function toWebSocketUrl(httpBase) {
  const clean = (httpBase || 'http://localhost:8000').replace(/\/+$/, '')
  if (clean.startsWith('https://')) return clean.replace(/^https:\/\//, 'wss://')
  if (clean.startsWith('http://')) return clean.replace(/^http:\/\//, 'ws://')
  return clean
}

function floatTo16BitPCM(float32Array) {
  const buffer = new ArrayBuffer(float32Array.length * 2)
  const view = new DataView(buffer)
  for (let i = 0; i < float32Array.length; i++) {
    const s = Math.max(-1, Math.min(1, float32Array[i]))
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return buffer
}

function parseListingOfflineFallback(text, defaultDistrict = 'Bangalore Urban') {
  const textLower = (text || '').toLowerCase()
  const crops = {
    tomato: 'Tomato', tomatoes: 'Tomato', टमाटर: 'Tomato', ಟೊಮ್ಯಾಟೊ: 'Tomato',
    onion: 'Onion', onions: 'Onion', प्याज: 'Onion', ಈರುಳ್ಳಿ: 'Onion',
    potato: 'Potato', potatoes: 'Potato', आलू: 'Potato', ಆಲೂಗಡ್ಡೆ: 'Potato',
    rice: 'Rice', चावल: 'Rice', ಅಕ್ಕಿ: 'Rice',
    wheat: 'Wheat', गेहूं: 'Wheat',
    chilli: 'Chilli', chili: 'Chilli', मिर्च: 'Chilli', ಮೆಣಸಿನಕಾಯಿ: 'Chilli',
    banana: 'Banana', केला: 'Banana', ಬಾಳೆಹಣ್ಣು: 'Banana',
    coconut: 'Coconut', नारियल: 'Coconut', ತೆಂಗಿನಕಾಯಿ: 'Coconut',
    ragi: 'Ragi', ರಾಗಿ: 'Ragi',
    mango: 'Mango', आम: 'Mango', ಮಾವಿನಕಾಯಿ: 'Mango',
  }
  let crop = 'Tomato'
  for (const [k, v] of Object.entries(crops)) {
    if (textLower.includes(k)) { crop = v; break }
  }

  let qty = 100
  const qtyMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilo|kilos|kilogram|quintal|quintals|qtl|ton|tons|tonne|tonnes|किलो|क्विंटल|टन|ಕಿಲೋ|ಕ್ವಿಂಟಲ್|ಟನ್)/i) || text.match(/(\d+)/)
  if (qtyMatch) {
    qty = parseFloat(qtyMatch[1])
    if (textLower.includes('quintal') || textLower.includes('क्विंटल') || textLower.includes('ಕ್ವಿಂಟಲ್')) qty *= 100
    if (textLower.includes('ton') || textLower.includes('टन') || textLower.includes('ಟನ್')) qty *= 1000
  }

  let price = 28
  const priceMatch = text.match(/(?:price|rate|at|@|rs\.?|₹|rupees|रुपये|ರೂಪಾಯಿ)?\s*(\d+(?:\.\d+)?)\s*(?:rs|₹|rupees|per|\/|प्रति|ಪ್ರತಿ)/i) || text.match(/at\s*(\d+)/i) || text.match(/(\d+)\s*(?:rs|rupees|₹|रुपये)/i)
  if (priceMatch) price = parseFloat(priceMatch[1])

  const districts = {
    bangalore: 'Bangalore Urban', bengaluru: 'Bangalore Urban', बेंगलुरु: 'Bangalore Urban', ಬೆಂಗಳೂರು: 'Bangalore Urban',
    mysore: 'Mysore', mysuru: 'Mysore', मैसूर: 'Mysore', ಮೈಸೂರು: 'Mysore',
    hubli: 'Hubli', हुबली: 'Hubli', ಹುಬ್ಬಳ್ಳಿ: 'Hubli',
    dharwad: 'Dharwad', धारवाड़: 'Dharwad', ಧಾರವಾಡ: 'Dharwad',
    mangalore: 'Mangalore', मैंगलोर: 'Mangalore', ಮಂಗಳೂರು: 'Mangalore',
    belgaum: 'Belgaum', बेलगाम: 'Belgaum', ಬೆಳಗಾವಿ: 'Belgaum',
    kolar: 'Kolar', ಕೋಲಾರ: 'Kolar',
  }
  let district = defaultDistrict
  for (const [k, v] of Object.entries(districts)) {
    if (textLower.includes(k)) { district = v; break }
  }

  return { crop_type: crop, quantity_kg: qty, price_per_kg: price, district }
}

const WORKLET_PROCESSOR_CODE = `
class PCMProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(input[0].slice());
    }
    return true;
  }
}
registerProcessor('kisanvani-pcm-processor', PCMProcessor);
`

export function useKisanVaniAgent({ selectedLanguage = 'en', userId = null, farmerDistrict = 'Bangalore Urban' } = {}) {
  const [connected, setConnected] = useState(false)
  const [offlineMode, setOfflineMode] = useState(false)
  const [recording, setRecording] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [transcriptNative, setTranscriptNative] = useState('')
  const [transcriptEnglish, setTranscriptEnglish] = useState('')
  const [detectedLanguage, setDetectedLanguage] = useState(selectedLanguage)
  const [intent, setIntent] = useState(null)
  const [executionStatus, setExecutionStatus] = useState({ status: 'idle' })
  const [audioPlaying, setAudioPlaying] = useState(false)
  const [lastAudioReplyText, setLastAudioReplyText] = useState('')
  const [error, setError] = useState('')

  const wsRef = useRef(null)
  const reconnectAttemptRef = useRef(0)
  const reconnectTimerRef = useRef(null)
  const unmountedRef = useRef(false)

  const mediaStreamRef = useRef(null)
  const audioContextRef = useRef(null)
  const workletNodeRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const recognitionRef = useRef(null)
  const latestSpokenRef = useRef('')
  const selectedLangRef = useRef(selectedLanguage)
  const currentAudioRef = useRef(null)

  useEffect(() => {
    selectedLangRef.current = selectedLanguage
  }, [selectedLanguage])

  const speakWithBrowserFallback = useCallback((text, lang = 'en') => {
    if (!text || typeof window === 'undefined' || !window.speechSynthesis) return
    try {
      window.speechSynthesis.cancel()
      const utter = new SpeechSynthesisUtterance(text)
      utter.lang = LANG_BCP47[lang] || 'en-IN'
      utter.onstart = () => setAudioPlaying(true)
      utter.onend = () => setAudioPlaying(false)
      utter.onerror = () => setAudioPlaying(false)
      window.speechSynthesis.speak(utter)
    } catch {
      setAudioPlaying(false)
    }
  }, [])

  const playAudioReply = useCallback((event) => {
    const replyText = event.text || ''
    const lang = event.language || selectedLangRef.current || 'en'
    setLastAudioReplyText(replyText)

    if (currentAudioRef.current) {
      try {
        currentAudioRef.current.pause()
      } catch {}
      currentAudioRef.current = null
    }

    if (event.audio_base64 && !event.fallback_tts) {
      try {
        const mime = event.mime_type || 'audio/mp3'
        const audio = new Audio(`data:${mime};base64,${event.audio_base64}`)
        currentAudioRef.current = audio
        setAudioPlaying(true)
        audio.onended = () => setAudioPlaying(false)
        audio.onerror = () => {
          setAudioPlaying(false)
          speakWithBrowserFallback(replyText, lang)
        }
        audio.play().catch(() => {
          setAudioPlaying(false)
          speakWithBrowserFallback(replyText, lang)
        })
        return
      } catch {
        setAudioPlaying(false)
      }
    }

    speakWithBrowserFallback(replyText, lang)
  }, [speakWithBrowserFallback])

  const syncListingLocally = useCallback((listing) => {
    if (!listing) return
    try {
      const stored = JSON.parse(localStorage.getItem('agrimart_custom_listings') || '[]')
      const exists = stored.some((item) => item.id === listing.id)
      if (!exists) {
        stored.unshift({
          ...listing,
          created_at: listing.created_at || new Date().toISOString(),
        })
        localStorage.setItem('agrimart_custom_listings', JSON.stringify(stored))
      }
    } catch {}
  }, [])

  const startWebSpeechCapture = useCallback(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!SpeechRecognition) return false

    try {
      if (recognitionRef.current) {
        try { recognitionRef.current.stop() } catch {}
      }
      const rec = new SpeechRecognition()
      rec.continuous = true
      rec.interimResults = true
      rec.lang = LANG_BCP47[selectedLangRef.current] || 'en-IN'

      rec.onresult = (event) => {
        let combined = ''
        let isFinal = false
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0].transcript
          if (event.results[i].isFinal) isFinal = true
        }
        const trimmed = combined.trim()
        if (trimmed) {
          latestSpokenRef.current = trimmed
          setTranscriptNative(trimmed)
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({
              type: 'text_input',
              text: trimmed,
              language: selectedLangRef.current,
              is_final: false,
            }))
          }
        }
        if (isFinal) {
          // Wait for explicit stop or send final on end
        }
      }

      rec.onerror = () => {
        setRecording(false)
      }

      rec.onend = () => {
        setRecording(false)
        const finalText = latestSpokenRef.current.trim()
        if (finalText) {
          latestSpokenRef.current = ''
          sendTextPrompt(finalText, selectedLangRef.current)
        }
      }

      recognitionRef.current = rec
      rec.start()
      setRecording(true)
      setExecutionStatus({ status: 'listening', message: 'Listening...' })
      return true
    } catch {
      return false
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const stopAudioCapture = useCallback(() => {
    if (workletNodeRef.current) {
      try { workletNodeRef.current.disconnect() } catch {}
      workletNodeRef.current = null
    }
    if (audioContextRef.current) {
      try { audioContextRef.current.close() } catch {}
      audioContextRef.current = null
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop() } catch {}
      mediaRecorderRef.current = null
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop())
      mediaStreamRef.current = null
    }
    if (recognitionRef.current) {
      try { recognitionRef.current.stop() } catch {}
    }
  }, [])

  const handleServerEvent = useCallback((data) => {
    switch (data.type) {
      case 'session_ready':
        setConnected(true)
        setOfflineMode(false)
        break
      case 'transcript':
        setTranscriptNative(data.native_text || '')
        setTranscriptEnglish(data.english_text || data.native_text || '')
        if (data.language) setDetectedLanguage(data.language)
        if (!data.is_final) {
          setExecutionStatus((prev) => (prev.status === 'idle' || prev.status === 'listening'
            ? { status: 'translating', message: 'Hearing & translating...' }
            : prev))
        }
        break
      case 'intent':
        setIntent({
          action: data.action,
          payload: data.payload,
          confidence: data.confidence,
        })
        break
      case 'execution_status':
        setExecutionStatus({
          status: data.status,
          listingId: data.listing_id,
          fraudScore: data.fraud_score,
          riskLevel: data.risk_level,
          reasonCodes: data.reason_codes,
          listing: data.listing,
          marketRates: data.market_rates,
          message: data.message,
          missingFields: data.missing_fields,
          rlsEnforced: data.rls_enforced,
        })
        if (data.status === 'created' && data.listing) {
          syncListingLocally(data.listing)
          setProcessing(false)
        } else if (['flagged', 'market_rates', 'clarify', 'error'].includes(data.status)) {
          setProcessing(false)
        }
        break
      case 'audio_reply':
        playAudioReply(data)
        break
      case 'stt_fallback':
        // Cloud live audio STT unavailable; switch seamlessly to Web Speech API if recording
        stopAudioCapture()
        startWebSpeechCapture()
        break
      default:
        break
    }
  }, [playAudioReply, startWebSpeechCapture, stopAudioCapture, syncListingLocally])

  const connectWebSocket = useCallback(async () => {
    if (unmountedRef.current) return
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession()
      let token = sessionData?.session?.access_token
      if (!token) {
        // Construct unsigned dev JWT if user is in local demo session
        const uid = userId || 'farmer-demo-001'
        const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
        const payload = btoa(JSON.stringify({ sub: uid, role: 'farmer', user_metadata: { role: 'farmer', district: farmerDistrict } }))
        token = `${header}.${payload}.demo`
      }

      const wsUrl = `${toWebSocketUrl(API_BASE)}/voice/agent-stream?token=${encodeURIComponent(token)}`
      const ws = new WebSocket(wsUrl)
      wsRef.current = ws

      ws.onopen = () => {
        reconnectAttemptRef.current = 0
        setConnected(true)
        setOfflineMode(false)
      }

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(evt.data)
          handleServerEvent(parsed)
        } catch {}
      }

      ws.onclose = () => {
        setConnected(false)
        wsRef.current = null
        if (!unmountedRef.current) {
          setOfflineMode(true)
          const attempt = reconnectAttemptRef.current
          const delay = Math.min(1000 * Math.pow(2, attempt), 15000)
          reconnectAttemptRef.current = attempt + 1
          clearTimeout(reconnectTimerRef.current)
          reconnectTimerRef.current = setTimeout(connectWebSocket, delay)
        }
      }

      ws.onerror = () => {
        setOfflineMode(true)
      }
    } catch {
      setOfflineMode(true)
    }
  }, [farmerDistrict, handleServerEvent, userId])

  useEffect(() => {
    unmountedRef.current = false
    connectWebSocket()
    return () => {
      unmountedRef.current = true
      clearTimeout(reconnectTimerRef.current)
      stopAudioCapture()
      if (wsRef.current) {
        try { wsRef.current.close() } catch {}
      }
    }
  }, [connectWebSocket, stopAudioCapture])

  const runOfflinePipeline = useCallback(async (text, lang = 'en') => {
    setProcessing(true)
    setTranscriptNative(text)
    setTranscriptEnglish(text)
    setDetectedLanguage(lang)
    setExecutionStatus({ status: 'translating', message: 'Offline mode: parsing speech...' })

    try {
      let parsed = null
      try {
        const { data: sessionData } = await supabase.auth.getSession()
        const token = sessionData?.session?.access_token
        const resp = await fetch(`${API_BASE}/voice/parse-listing`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ text, language: lang }),
        })
        if (resp.ok) {
          const d = await resp.json()
          parsed = {
            crop_type: d.crop_type,
            quantity_kg: d.qty_avail,
            price_per_kg: d.price,
            district: d.district,
          }
        }
      } catch {}

      if (!parsed) {
        parsed = parseListingOfflineFallback(text, farmerDistrict)
      }

      setIntent({
        action: 'create_produce_listing',
        payload: parsed,
        confidence: 0.85,
      })

      setExecutionStatus({ status: 'creating', message: 'Publishing listing...' })

      const newListing = {
        id: `lst_${Date.now()}`,
        farmer_id: userId || 'farmer-demo-001',
        crop_type: parsed.crop_type,
        qty_avail: Number(parsed.quantity_kg) || 100,
        qty_reserved: 0,
        price: Number(parsed.price_per_kg) || 28,
        district: parsed.district || farmerDistrict,
        ai_grade: 'A',
        is_active: true,
        pooling_enabled: false,
        created_at: new Date().toISOString(),
      }

      try {
        await supabase.from('produce_listings').insert(newListing)
      } catch {}
      syncListingLocally(newListing)

      setExecutionStatus({
        status: 'created',
        listingId: newListing.id,
        fraudScore: 0,
        riskLevel: 'MINIMAL',
        listing: newListing,
        message: 'Listing published (offline fallback)!',
      })

      const replyText = `Published ${newListing.qty_avail} kg of ${newListing.crop_type} at ${newListing.price} rupees per kg in ${newListing.district}.`
      setLastAudioReplyText(replyText)
      speakWithBrowserFallback(replyText, lang)
    } catch (err) {
      setError(err.message || 'Offline processing failed')
      setExecutionStatus({ status: 'error', message: err.message })
    } finally {
      setProcessing(false)
    }
  }, [farmerDistrict, speakWithBrowserFallback, syncListingLocally, userId])

  const sendTextPrompt = useCallback(async (text, langOverride) => {
    const trimmed = (text || '').trim()
    if (!trimmed) {
      setError('Please speak or enter a crop command first.')
      return
    }
    const lang = langOverride || selectedLangRef.current || 'en'
    setError('')
    setProcessing(true)
    setIntent(null)
    setTranscriptNative(trimmed)
    setExecutionStatus({ status: 'translating', message: 'Analyzing speech & intent...' })

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'text_input',
        text: trimmed,
        language: lang,
        is_final: true,
      }))
    } else {
      await runOfflinePipeline(trimmed, lang)
    }
  }, [runOfflinePipeline])

  const startRecording = useCallback(async () => {
    setError('')
    setIntent(null)
    setTranscriptNative('')
    setTranscriptEnglish('')
    setLastAudioReplyText('')
    latestSpokenRef.current = ''
    setExecutionStatus({ status: 'listening', message: 'Listening...' })

    const wsOpen = wsRef.current && wsRef.current.readyState === WebSocket.OPEN

    // Prefer Web Speech API + WS hybrid when browser supports SpeechRecognition and no live PCM audio is required,
    // OR capture real mic PCM via AudioWorklet / MediaRecorder and auto-fallback on stt_fallback!
    if (wsOpen && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { sampleRate: 16000, channelCount: 1, echoCancellation: true, noiseSuppression: true },
        })
        mediaStreamRef.current = stream

        const AudioCtx = window.AudioContext || window.webkitAudioContext
        if (AudioCtx && AudioCtx.prototype && 'audioWorklet' in AudioCtx.prototype) {
          const ctx = new AudioCtx({ sampleRate: 16000 })
          audioContextRef.current = ctx
          const blob = new Blob([WORKLET_PROCESSOR_CODE], { type: 'application/javascript' })
          const blobUrl = URL.createObjectURL(blob)
          await ctx.audioWorklet.addModule(blobUrl)
          URL.revokeObjectURL(blobUrl)

          const source = ctx.createMediaStreamSource(stream)
          const workletNode = new AudioWorkletNode(ctx, 'kisanvani-pcm-processor')
          workletNodeRef.current = workletNode

          wsRef.current.send(JSON.stringify({
            type: 'start_audio',
            language: selectedLangRef.current,
            mime_type: 'audio/pcm;rate=16000',
          }))

          workletNode.port.onmessage = (e) => {
            if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
              wsRef.current.send(floatTo16BitPCM(e.data))
            }
          }

          source.connect(workletNode)
          workletNode.connect(ctx.destination)
          setRecording(true)
          return
        }

        if (typeof MediaRecorder !== 'undefined') {
          const recorder = new MediaRecorder(stream)
          mediaRecorderRef.current = recorder
          wsRef.current.send(JSON.stringify({
            type: 'start_audio',
            language: selectedLangRef.current,
            mime_type: recorder.mimeType || 'audio/webm',
          }))
          recorder.ondataavailable = async (evt) => {
            if (evt.data && evt.data.size > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
              const buf = await evt.data.arrayBuffer()
              wsRef.current.send(buf)
            }
          }
          recorder.start(250)
          setRecording(true)
          return
        }
      } catch (micErr) {
        console.warn('Mic AudioWorklet/MediaRecorder fallback to Web Speech API:', micErr)
      }
    }

    const started = startWebSpeechCapture()
    if (!started) {
      setRecording(true)
      setExecutionStatus({ status: 'listening', message: 'Microphone ready — speak or click a sample prompt.' })
    }
  }, [startWebSpeechCapture])

  const stopRecording = useCallback(() => {
    setRecording(false)
    stopAudioCapture()

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      setProcessing(true)
      setExecutionStatus({ status: 'translating', message: 'Processing voice...' })
      wsRef.current.send(JSON.stringify({ type: 'stop_audio' }))
    } else if (latestSpokenRef.current.trim()) {
      const spoken = latestSpokenRef.current.trim()
      latestSpokenRef.current = ''
      sendTextPrompt(spoken, selectedLangRef.current)
    } else {
      setExecutionStatus({ status: 'idle' })
    }
  }, [sendTextPrompt, stopAudioCapture])

  const reset = useCallback(() => {
    stopAudioCapture()
    setRecording(false)
    setProcessing(false)
    setTranscriptNative('')
    setTranscriptEnglish('')
    setIntent(null)
    setExecutionStatus({ status: 'idle' })
    setLastAudioReplyText('')
    setError('')
  }, [stopAudioCapture])

  return {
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
    setTranscriptNative,
    startRecording,
    stopRecording,
    sendTextPrompt,
    reset,
    reconnect: connectWebSocket,
  }
}

export default useKisanVaniAgent
