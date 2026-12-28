// Real-time Pipecat Cascaded Voice Agent Hook (STT -> LLM w/ Function Calling -> TTS)
// Streams 16kHz PCM mic audio over WS /voice/agent-stream, renders live transcripts &
// execution_status action cards, and plays streaming PCM audio with barge-in interruption.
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

function downsampleTo16kPCM(float32Array, inputSampleRate) {
  let samples = float32Array
  if (inputSampleRate && inputSampleRate !== 16000) {
    const ratio = inputSampleRate / 16000
    const newLen = Math.max(1, Math.round(float32Array.length / ratio))
    const resampled = new Float32Array(newLen)
    for (let i = 0; i < newLen; i++) {
      const idx = Math.min(float32Array.length - 1, Math.round(i * ratio))
      resampled[i] = float32Array[idx]
    }
    samples = resampled
  }
  const buffer = new ArrayBuffer(samples.length * 2)
  const view = new DataView(buffer)
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }
  return buffer
}

function parseListingOfflineFallback(text, defaultDistrict = 'Bangalore Urban') {
  const textLower = (text || '').toLowerCase()
  const crops = {
    tomato: 'Tomato', tomatoes: 'Tomato', टमाटर: 'Tomato', ಟೊಮ್ಯಾಟೊ: 'Tomato',
    onion: 'Onion', onions: 'Onion', प्याज: 'Onion', ಈರುಳ್ಳಿ: 'Onion', pyaaz: 'Onion',
    potato: 'Potato', potatoes: 'Potato', आलू: 'Potato', ಆಲೂಗಡ್ಡೆ: 'Potato',
    rice: 'Rice', चावल: 'Rice', ಅಕ್ಕಿ: 'Rice',
    wheat: 'Wheat', गेहूं: 'Wheat',
    chilli: 'Chilli', chili: 'Chilli', मिर्च: 'Chilli', ಮೆಣಸಿನಕಾಯಿ: 'Chilli',
    banana: 'Banana', केला: 'Banana', ಬಾಳೆಹಣ್ಣು: 'Banana',
    coconut: 'Coconut', नारियल: 'Coconut', ತೆಂಗಿನಕಾಯಿ: 'Coconut',
    ragi: 'Ragi', ರಾಗಿ: 'Ragi',
    mango: 'Mango', आम: 'Mango', ಮಾವಿನಕಾಯಿ: 'Mango',
  }
  let crop_type = 'Tomato'
  for (const [k, v] of Object.entries(crops)) {
    if (textLower.includes(k)) { crop_type = v; break }
  }

  let quantity_kg = 100
  const qtyMatch = text.match(/(\d+(?:\.\d+)?)\s*(?:kg|kgs|kilo|kilos|kilogram|quintal|quintals|qtl|ton|tons|tonne|tonnes|किलो|क्विंटल|टन|ಕಿಲೋ|ಕ್ವಿಂಟಲ್|ಟನ್)/i) || text.match(/(\d+)/)
  if (qtyMatch) {
    quantity_kg = parseFloat(qtyMatch[1])
    if (textLower.includes('quintal') || textLower.includes('क्विंटल') || textLower.includes('ಕ್ವಿಂಟಲ್')) quantity_kg *= 100
    if (textLower.includes('ton') || textLower.includes('टन') || textLower.includes('ಟನ್')) quantity_kg *= 1000
  }

  let price_per_kg = 28
  const priceMatch = text.match(/(?:price|rate|at|@|rs\.?|₹|rupees|रुपये|ರೂಪಾಯಿ)?\s*(\d+(?:\.\d+)?)\s*(?:rs|₹|rupees|per|\/|प्रति|ಪ್ರತಿ)/i) || text.match(/at\s*(\d+)/i) || text.match(/(\d+)\s*(?:rs|rupees|₹|रुपये)/i)
  if (priceMatch) price_per_kg = parseFloat(priceMatch[1])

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

  return { crop_type, quantity_kg, price_per_kg, district }
}

const WORKLET_CODE = `
class KisanVaniPCMWorklet extends AudioWorkletProcessor {
  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      this.port.postMessage(input[0].slice());
    }
    return true;
  }
}
registerProcessor('kisanvani-pcm-worklet', KisanVaniPCMWorklet);
`

export function useVoiceAgent({ selectedLanguage = 'en', userId = null, farmerDistrict = 'Bangalore Urban' } = {}) {
  const [connected, setConnected] = useState(false)
  const [offlineMode, setOfflineMode] = useState(false)
  const [sttProvider, setSttProvider] = useState('offline')
  const [recording, setRecording] = useState(false)
  const [processing, setProcessing] = useState(false)

  const [transcript, setTranscript] = useState('')
  const [isTranscriptFinal, setIsTranscriptFinal] = useState(false)
  const [detectedLanguage, setDetectedLanguage] = useState(selectedLanguage)

  const [actionPayload, setActionPayload] = useState(null)
  const [executionStatus, setExecutionStatus] = useState({ status: 'idle' })
  const [audioPlaying, setAudioPlaying] = useState(false)
  const [lastSpokenReply, setLastSpokenReply] = useState('')
  const [error, setError] = useState('')

  const wsRef = useRef(null)
  const reconnectAttemptRef = useRef(0)
  const reconnectTimerRef = useRef(null)
  const unmountedRef = useRef(false)

  const selectedLangRef = useRef(selectedLanguage)
  const sttProviderRef = useRef('offline')
  const audioOutRateRef = useRef(22050)

  // Mic capture refs
  const micStreamRef = useRef(null)
  const micCtxRef = useRef(null)
  const workletRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const recognitionRef = useRef(null)
  const latestSpokenRef = useRef('')

  // Streaming TTS playback queue refs (supports instant barge-in clear)
  const playbackCtxRef = useRef(null)
  const nextPlayTimeRef = useRef(0)
  const activeSourcesRef = useRef([])

  useEffect(() => {
    selectedLangRef.current = selectedLanguage
  }, [selectedLanguage])

  const clearAudioQueue = useCallback(() => {
    activeSourcesRef.current.forEach((src) => {
      try {
        src.stop()
        src.disconnect()
      } catch {}
    })
    activeSourcesRef.current = []
    if (playbackCtxRef.current) {
      nextPlayTimeRef.current = playbackCtxRef.current.currentTime
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel()
      } catch {}
    }
    setAudioPlaying(false)
  }, [])

  const speakBrowserFallback = useCallback((text, lang = 'en') => {
    if (!text) return
    setLastSpokenReply(text)
    if (typeof window === 'undefined' || !window.speechSynthesis) return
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

  const enqueuePCM16Audio = useCallback(async (arrayBuffer) => {
    if (!arrayBuffer || arrayBuffer.byteLength < 2) return
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      if (!AudioCtx) return
      if (!playbackCtxRef.current) {
        playbackCtxRef.current = new AudioCtx()
      }
      const ctx = playbackCtxRef.current
      if (ctx.state === 'suspended') {
        await ctx.resume()
      }

      const int16 = new Int16Array(arrayBuffer)
      const float32 = new Float32Array(int16.length)
      for (let i = 0; i < int16.length; i++) {
        float32[i] = int16[i] / 32768
      }

      const sampleRate = audioOutRateRef.current || 22050
      const audioBuf = ctx.createBuffer(1, float32.length, sampleRate)
      audioBuf.copyToChannel(float32, 0)

      const source = ctx.createBufferSource()
      source.buffer = audioBuf
      source.connect(ctx.destination)

      const startAt = Math.max(ctx.currentTime, nextPlayTimeRef.current)
      nextPlayTimeRef.current = startAt + audioBuf.duration

      activeSourcesRef.current.push(source)
      setAudioPlaying(true)

      source.onended = () => {
        activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source)
        if (activeSourcesRef.current.length === 0) {
          setAudioPlaying(false)
        }
      }
      source.start(startAt)
    } catch {}
  }, [])

  const syncListingLocally = useCallback((listing) => {
    if (!listing) return
    try {
      const stored = JSON.parse(localStorage.getItem('agrimart_custom_listings') || '[]')
      if (!stored.some((item) => item.id === listing.id)) {
        stored.unshift({
          ...listing,
          created_at: listing.created_at || new Date().toISOString(),
        })
        localStorage.setItem('agrimart_custom_listings', JSON.stringify(stored))
      }
    } catch {}
  }, [])

  const handleServerJson = useCallback((data) => {
    switch (data.type) {
      case 'session_ready':
        setConnected(true)
        setOfflineMode(false)
        if (data.audio_out_sample_rate) {
          audioOutRateRef.current = data.audio_out_sample_rate
        }
        if (data.stt_provider) {
          sttProviderRef.current = data.stt_provider
          setSttProvider(data.stt_provider)
        }
        break
      case 'transcript':
        setTranscript(data.text || '')
        setIsTranscriptFinal(Boolean(data.is_final))
        if (data.language) setDetectedLanguage(data.language)
        if (data.is_final) {
          setExecutionStatus((prev) =>
            prev.status === 'idle' || prev.status === 'listening'
              ? { status: 'creating', message: 'Parsing intent...' }
              : prev
          )
        }
        break
      case 'execution_status':
        if (data.payload) setActionPayload(data.payload)
        setExecutionStatus({
          status: data.status,
          listingId: data.listing_id,
          fraudScore: data.fraud_score,
          riskLevel: data.risk_level,
          reasonCodes: data.reason_codes,
          listing: data.listing,
          marketRates: data.market_rates,
          message: data.message,
          rlsEnforced: data.rls_enforced,
        })
        if (data.status === 'created' && data.listing) {
          syncListingLocally(data.listing)
          setProcessing(false)
        } else if (['flagged', 'market_rates', 'clarify', 'error'].includes(data.status)) {
          setProcessing(false)
        }
        break
      case 'tts_fallback':
        speakBrowserFallback(data.text, data.language || selectedLangRef.current)
        setProcessing(false)
        break
      case 'interruption':
        // Barge-in detected by SileroVAD: immediately stop & clear queued TTS audio
        clearAudioQueue()
        break
      default:
        break
    }
  }, [clearAudioQueue, speakBrowserFallback, syncListingLocally])

  const stopMicCapture = useCallback(() => {
    if (workletRef.current) {
      try { workletRef.current.disconnect() } catch {}
      workletRef.current = null
    }
    if (micCtxRef.current) {
      try { micCtxRef.current.close() } catch {}
      micCtxRef.current = null
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop() } catch {}
      mediaRecorderRef.current = null
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop())
      micStreamRef.current = null
    }
    if (recognitionRef.current) {
      try { recognitionRef.current.stop() } catch {}
    }
  }, [])

  const connectWebSocket = useCallback(async () => {
    if (unmountedRef.current) return
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return
    }

    try {
      const { data: sessionData } = await supabase.auth.getSession()
      let token = sessionData?.session?.access_token
      if (!token) {
        const uid = userId || 'farmer-demo-001'
        const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
        const payload = btoa(JSON.stringify({ sub: uid, role: 'farmer', user_metadata: { role: 'farmer', district: farmerDistrict } }))
        token = `${header}.${payload}.demo`
      }

      const wsUrl = `${toWebSocketUrl(API_BASE)}/voice/agent-stream?token=${encodeURIComponent(token)}`
      const ws = new WebSocket(wsUrl)
      ws.binaryType = 'arraybuffer'
      wsRef.current = ws

      ws.onopen = () => {
        reconnectAttemptRef.current = 0
        setConnected(true)
        setOfflineMode(false)
      }

      ws.onmessage = (evt) => {
        if (evt.data instanceof ArrayBuffer) {
          enqueuePCM16Audio(evt.data)
          return
        }
        if (typeof evt.data === 'string') {
          try {
            handleServerJson(JSON.parse(evt.data))
          } catch {}
        }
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
  }, [enqueuePCM16Audio, farmerDistrict, handleServerJson, userId])

  useEffect(() => {
    unmountedRef.current = false
    connectWebSocket()
    return () => {
      unmountedRef.current = true
      clearTimeout(reconnectTimerRef.current)
      stopMicCapture()
      clearAudioQueue()
      if (wsRef.current) {
        try { wsRef.current.close() } catch {}
      }
    }
  }, [clearAudioQueue, connectWebSocket, stopMicCapture])

  const runRestOfflineFallback = useCallback(async (text, lang = 'en') => {
    setProcessing(true)
    setTranscript(text)
    setIsTranscriptFinal(true)
    setDetectedLanguage(lang)
    setExecutionStatus({ status: 'creating', message: 'Creating Listing (offline fallback)...' })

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

      setActionPayload(parsed)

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
        message: 'Listed in Marketplace',
      })
      speakBrowserFallback(
        `Listed ${newListing.qty_avail} kg of ${newListing.crop_type} at ${newListing.price} rupees per kg in ${newListing.district}.`,
        lang
      )
    } catch (err) {
      setError(err.message || 'Voice fallback failed')
      setExecutionStatus({ status: 'error', message: err.message })
    } finally {
      setProcessing(false)
    }
  }, [farmerDistrict, speakBrowserFallback, syncListingLocally, userId])

  const sendTextPrompt = useCallback(async (text, langOverride) => {
    const trimmed = (text || '').trim()
    if (!trimmed) {
      setError('Please speak or enter a voice command first.')
      return
    }
    clearAudioQueue()
    const lang = langOverride || selectedLangRef.current || 'en'
    setError('')
    setProcessing(true)
    setTranscript(trimmed)
    setIsTranscriptFinal(true)
    setActionPayload(null)
    setExecutionStatus({ status: 'creating', message: 'Creating Listing...' })

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({
        type: 'text_input',
        text: trimmed,
        language: lang,
        is_final: true,
      }))
    } else {
      await runRestOfflineFallback(trimmed, lang)
    }
  }, [clearAudioQueue, runRestOfflineFallback])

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
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0].transcript
        }
        const trimmed = combined.trim()
        if (trimmed) {
          latestSpokenRef.current = trimmed
          setTranscript(trimmed)
          setIsTranscriptFinal(false)
          if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({
              type: 'text_input',
              text: trimmed,
              language: selectedLangRef.current,
              is_final: false,
            }))
          }
        }
      }

      rec.onerror = () => setRecording(false)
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
  }, [sendTextPrompt])

  const startRecording = useCallback(async () => {
    // Support instant client-side barge-in when user starts speaking again
    clearAudioQueue()
    setError('')
    setActionPayload(null)
    setTranscript('')
    setIsTranscriptFinal(false)
    latestSpokenRef.current = ''
    setExecutionStatus({ status: 'listening', message: 'Listening...' })

    const wsOpen = wsRef.current && wsRef.current.readyState === WebSocket.OPEN

    // When Groq Whisper STT is active on the backend, stream 16kHz PCM audio frames directly
    if (wsOpen && sttProviderRef.current === 'groq' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { sampleRate: 16000, channelCount: 1, echoCancellation: true, noiseSuppression: true },
        })
        micStreamRef.current = stream

        const AudioCtx = window.AudioContext || window.webkitAudioContext
        if (AudioCtx && AudioCtx.prototype && 'audioWorklet' in AudioCtx.prototype) {
          const ctx = new AudioCtx({ sampleRate: 16000 })
          micCtxRef.current = ctx
          const blob = new Blob([WORKLET_CODE], { type: 'application/javascript' })
          const blobUrl = URL.createObjectURL(blob)
          await ctx.audioWorklet.addModule(blobUrl)
          URL.revokeObjectURL(blobUrl)

          const source = ctx.createMediaStreamSource(stream)
          const node = new AudioWorkletNode(ctx, 'kisanvani-pcm-worklet')
          workletRef.current = node

          node.port.onmessage = (e) => {
            if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
              wsRef.current.send(downsampleTo16kPCM(e.data, ctx.sampleRate))
            }
          }

          source.connect(node)
          node.connect(ctx.destination)
          setRecording(true)
          return
        }

        if (typeof MediaRecorder !== 'undefined') {
          const recorder = new MediaRecorder(stream)
          mediaRecorderRef.current = recorder
          recorder.ondataavailable = async (evt) => {
            if (evt.data && evt.data.size > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
              const buf = await evt.data.arrayBuffer()
              wsRef.current.send(buf)
            }
          }
          recorder.start(200)
          setRecording(true)
          return
        }
      } catch (err) {
        console.warn('AudioWorklet/MediaRecorder unavailable, falling back to Web Speech API:', err)
      }
    }

    if (!startWebSpeechCapture()) {
      setRecording(true)
      setExecutionStatus({ status: 'listening', message: 'Microphone ready — speak or click a sample prompt.' })
    }
  }, [clearAudioQueue, startWebSpeechCapture])

  const stopRecording = useCallback(() => {
    setRecording(false)
    stopMicCapture()

    if (latestSpokenRef.current.trim()) {
      const text = latestSpokenRef.current.trim()
      latestSpokenRef.current = ''
      sendTextPrompt(text, selectedLangRef.current)
    } else if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      setExecutionStatus({ status: 'idle' })
    }
  }, [sendTextPrompt, stopMicCapture])

  const reset = useCallback(() => {
    stopMicCapture()
    clearAudioQueue()
    setRecording(false)
    setProcessing(false)
    setTranscript('')
    setIsTranscriptFinal(false)
    setActionPayload(null)
    setExecutionStatus({ status: 'idle' })
    setLastSpokenReply('')
    setError('')
  }, [clearAudioQueue, stopMicCapture])

  return {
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
    reconnect: connectWebSocket,
  }
}

export default useVoiceAgent
