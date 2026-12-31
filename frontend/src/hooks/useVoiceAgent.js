// Real-time Pipecat Cascaded Voice Agent Hook (STT -> LLM w/ Function Calling -> TTS)
// Streams 16kHz PCM mic audio over WS /voice/agent-stream, renders live transcripts &
// execution_status action cards, and plays streaming PCM audio with barge-in interruption.
import { useState, useRef, useEffect, useCallback } from 'react'
import { supabase } from '../lib/supabaseClient'
import { API_BASE } from '../lib/api'

import i18n from '../i18n'
import { translateCrop, translateDistrict } from '../lib/i18nData'
import { LANG_BCP47, preferredVoice, recognitionText, normalizeSpeech, parseListingOfflineFallback } from '../lib/voiceLanguage'

const voiceText = (lang, key, params) => i18n.t('farmer:kisanVani.' + key, { lng: lang, ...params })

function toWebSocketUrl(httpBase) {
  const url = new URL(httpBase, window.location.origin)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url.href.replace(/\/+$/, '')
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
  const captureId = useRef(0)
  const replyId = useRef(0)
  const recognitionRef = useRef(null)
  const turnId = useRef(0)

  // Streaming TTS playback queue refs (supports instant barge-in clear)
  const playbackCtxRef = useRef(null)
  const nextPlayTimeRef = useRef(0)
  const activeSourcesRef = useRef([])

  useEffect(() => {
    selectedLangRef.current = selectedLanguage
  }, [selectedLanguage])

  const clearAudioQueue = useCallback(() => {
    replyId.current++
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
    const id = ++replyId.current
    const unavailable = () => {
      if (replyId.current !== id) return
      setAudioPlaying(false)
      setError(voiceText(lang, 'voiceUnavailable'))
    }
    const synth = window.speechSynthesis
    if (!synth) return unavailable()
    try {
      synth.cancel()
      const utter = new SpeechSynthesisUtterance(text)
      const voices = synth.getVoices()
      const voice = preferredVoice(voices, lang)
      if (voice) utter.voice = voice
      else if (voices.length) return unavailable()
      utter.lang = LANG_BCP47[lang]
      utter.rate = 0.95
      utter.onstart = () => { if (id === replyId.current) setAudioPlaying(true) }
      utter.onend = () => { if (id === replyId.current) setAudioPlaying(false) }
      utter.onerror = unavailable
      synth.speak(utter)
    } catch {
      unavailable()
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

  const stopMicCapture = useCallback(() => {
    captureId.current++
    if (workletRef.current) {
      workletRef.current.port.onmessage = null
      try { workletRef.current.disconnect() } catch {}
      workletRef.current = null
    }
    if (micCtxRef.current) {
      try { micCtxRef.current.close() } catch {}
      micCtxRef.current = null
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop())
      micStreamRef.current = null
    }
    if (recognitionRef.current) {
      const rec = recognitionRef.current
      recognitionRef.current = null
      try { rec.abort() } catch {}
    }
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
          if (micStreamRef.current) {
            stopMicCapture()
            setRecording(false)
            setProcessing(true)
          }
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
        speakBrowserFallback(data.text, selectedLangRef.current)
        setProcessing(false)
        break
      case 'interruption':
        // Barge-in detected by SileroVAD: immediately stop & clear queued TTS audio
        clearAudioQueue()
        break
      default:
        break
    }
  }, [clearAudioQueue, speakBrowserFallback, stopMicCapture, syncListingLocally])

  const connectWebSocket = useCallback(async () => {
    if (unmountedRef.current) return
    if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
      return
    }

    const language = selectedLanguage
    try {
      const { data: sessionData } = await supabase.auth.getSession()
      if (unmountedRef.current || language !== selectedLangRef.current || wsRef.current) return
      let token = sessionData?.session?.access_token
      if (!token) {
        const uid = userId || 'farmer-demo-001'
        const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
        const payload = btoa(JSON.stringify({ sub: uid, role: 'farmer', user_metadata: { role: 'farmer', district: farmerDistrict } }))
        token = `${header}.${payload}.demo`
      }

      const wsUrl = `${toWebSocketUrl(API_BASE)}/voice/agent-stream?language=${language}&token=${encodeURIComponent(token)}`
      const ws = new WebSocket(wsUrl)
      ws.binaryType = 'arraybuffer'
      wsRef.current = ws

      ws.onopen = () => {
        reconnectAttemptRef.current = 0
      }

      ws.onmessage = (evt) => {
        if (wsRef.current !== ws) return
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
        if (wsRef.current !== ws) return
        if (micStreamRef.current) {
          stopMicCapture()
          setRecording(false)
          setError(voiceText(language, 'micUnavailable'))
        }
        sttProviderRef.current = 'offline'
        setProcessing(false)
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
        if (wsRef.current !== ws) return
        setOfflineMode(true)
      }
    } catch {
      setOfflineMode(true)
    }
  }, [enqueuePCM16Audio, farmerDistrict, handleServerJson, selectedLanguage, stopMicCapture, userId])

  useEffect(() => {
    unmountedRef.current = false
    window.speechSynthesis?.getVoices?.()
    setIsTranscriptFinal(false)
    setDetectedLanguage(selectedLanguage)
    setConnected(false)
    setRecording(false)
    setProcessing(false)
    setError('')
    setLastSpokenReply('')
    setTranscript('')
    setActionPayload(null)
    setExecutionStatus({ status: 'idle' })
    sttProviderRef.current = 'offline'
    connectWebSocket()
    return () => {
      unmountedRef.current = true
      turnId.current++
      clearTimeout(reconnectTimerRef.current)
      stopMicCapture()
      clearAudioQueue()
      if (wsRef.current) {
        try { wsRef.current.close() } catch {}
        wsRef.current = null
      }
    }
  }, [clearAudioQueue, connectWebSocket, selectedLanguage, stopMicCapture])

  const runRestOfflineFallback = useCallback(async (text, lang = 'en') => {
    setProcessing(true)
    const turn = ++turnId.current
    setTranscript(text)
    setIsTranscriptFinal(true)
    setDetectedLanguage(lang)
    setExecutionStatus({ status: 'creating', message: 'Creating Listing (offline fallback)...' })

    try {
      const local = parseListingOfflineFallback(text, farmerDistrict)
      if (!local) {
        const message = voiceText(lang, 'missingDetails')
        setExecutionStatus({ status: 'clarify', message })
        speakBrowserFallback(message, lang)
        return
      }
      let parsed = local
      try {
        const { data: sessionData } = await supabase.auth.getSession()
        const token = sessionData?.session?.access_token
        const resp = await fetch(`${API_BASE}/voice/parse-listing`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({ text: normalizeSpeech(text), language: lang }),
        })
        if (resp.ok) {
          const d = await resp.json()
          // The legacy parser fills absent fields with demo values. Keep explicit spoken values.
          if (d.crop_type === local.crop_type && d.district && d.district !== 'Bangalore Urban') {
            parsed = { ...local, district: d.district }
          }
        }
      } catch {}

      if (turn !== turnId.current) return

      setActionPayload(parsed)

      const newListing = {
        id: globalThis.crypto?.randomUUID?.() || `lst_${Date.now()}`,
        farmer_id: userId || 'farmer-demo-001',
        crop_type: parsed.crop_type,
        qty_avail: parsed.quantity_kg,
        qty_reserved: 0,
        price: parsed.price_per_kg,
        district: parsed.district || farmerDistrict,
        ai_grade: 'A',
        is_active: true,
        pooling_enabled: false,
        created_at: new Date().toISOString(),
      }

      try {
        await supabase.from('produce_listings').insert(newListing)
      } catch {}
      if (turn !== turnId.current) return
      syncListingLocally(newListing)

      setExecutionStatus({
        status: 'created',
        listingId: newListing.id,
        fraudScore: 0,
        riskLevel: 'MINIMAL',
        listing: newListing,
        message: 'Listed in Marketplace',
      })
      const td = i18n.getFixedT(lang, 'data')
      speakBrowserFallback(voiceText(lang, 'spokenListing', {
        qty: newListing.qty_avail, price: newListing.price,
        crop: translateCrop(td, newListing.crop_type), district: translateDistrict(td, newListing.district),
      }), lang)
    } catch (err) {
      if (turn !== turnId.current) return
      setError(err.message || 'Voice fallback failed')
      setExecutionStatus({ status: 'error', message: err.message })
    } finally {
      if (turn === turnId.current) setProcessing(false)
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
        text: normalizeSpeech(trimmed),
        language: lang,
        is_final: true,
      }))
    } else {
      await runRestOfflineFallback(trimmed, lang)
    }
  }, [clearAudioQueue, runRestOfflineFallback])

  const microphoneError = useCallback((key) => {
    stopMicCapture()
    setRecording(false)
    setExecutionStatus({ status: 'idle' })
    setError(voiceText(selectedLangRef.current, key))
  }, [stopMicCapture])

  const startWebSpeechCapture = useCallback(() => {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) return microphoneError('micUnavailable')
    const lang = selectedLangRef.current
    try {
      const rec = new Recognition()
      recognitionRef.current = rec
      rec.continuous = true
      rec.interimResults = true
      rec.lang = LANG_BCP47[lang]
      let result
      let silence
      let stopping = false
      const finish = () => {
        if (recognitionRef.current !== rec || stopping) return
        stopping = true
        clearTimeout(silence)
        rec.stop()
      }
      rec.finishTurn = finish
      rec.onresult = event => {
        if (recognitionRef.current !== rec) return
        clearTimeout(silence)
        result = recognitionText(event.results)
        setTranscript(result.text)
        // Allow a pause between crop, weight and price. Never publish interim words.
        if (result.final && !stopping) silence = setTimeout(finish, 2500)
      }
      rec.onerror = event => {
        clearTimeout(silence)
        if (recognitionRef.current !== rec) return
        const denied = ['not-allowed', 'service-not-allowed'].includes(event.error)
        microphoneError(denied ? 'micDenied' : event.error === 'no-speech' ? 'noSpeech' : 'micUnavailable')
      }
      rec.onend = () => {
        clearTimeout(silence)
        if (recognitionRef.current !== rec) return
        recognitionRef.current = null
        setRecording(false)
        if (!result?.final || !result.text) return microphoneError('noSpeech')
        sendTextPrompt(result.text, lang)
      }
      rec.start()
    } catch {
      microphoneError('micUnavailable')
    }
  }, [microphoneError, sendTextPrompt])

  const startRecording = useCallback(async () => {
    stopMicCapture()
    const id = captureId.current
    clearAudioQueue()
    setError('')
    setActionPayload(null)
    setTranscript('')
    setIsTranscriptFinal(false)
    setDetectedLanguage(selectedLangRef.current)
    setRecording(true)
    setExecutionStatus({ status: 'listening' })

    const ws = wsRef.current
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (ws?.readyState === WebSocket.OPEN && sttProviderRef.current === 'groq'
        && navigator.mediaDevices?.getUserMedia && AudioCtx && window.AudioWorkletNode) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { sampleRate: 16000, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        })
        if (id !== captureId.current) {
          stream.getTracks().forEach(track => track.stop())
          return
        }
        micStreamRef.current = stream
        const ctx = new AudioCtx({ sampleRate: 16000 })
        micCtxRef.current = ctx
        const url = URL.createObjectURL(new Blob([WORKLET_CODE], { type: 'application/javascript' }))
        try {
          await ctx.audioWorklet.addModule(url)
          if (ctx.state === 'suspended') await ctx.resume()
        } finally {
          URL.revokeObjectURL(url)
        }
        if (id !== captureId.current) return
        if (ws.readyState !== WebSocket.OPEN) throw Error('Voice socket closed')
        const node = new AudioWorkletNode(ctx, 'kisanvani-pcm-worklet')
        workletRef.current = node
        node.port.onmessage = e => {
          if (id === captureId.current && ws.readyState === WebSocket.OPEN) {
            ws.send(downsampleTo16kPCM(e.data, ctx.sampleRate))
          }
        }
        ctx.createMediaStreamSource(stream).connect(node)
        node.connect(ctx.destination)
        return
      } catch (err) {
        if (id !== captureId.current) return
        if (err.name === 'NotAllowedError') return microphoneError('micDenied')
        stopMicCapture()
      }
    }
    // MediaRecorder emits compressed audio, which the PCM endpoint cannot decode.
    startWebSpeechCapture()
  }, [clearAudioQueue, microphoneError, startWebSpeechCapture, stopMicCapture])

  const stopRecording = useCallback(() => {
    if (recognitionRef.current) {
      // Browser recognition can deliver a corrected final result after stop().
      recognitionRef.current.finishTurn()
      return
    }
    if (workletRef.current && wsRef.current?.readyState === WebSocket.OPEN) {
      // Let the server's speech detector close the last turn even on a quick tap.
      wsRef.current.send(new ArrayBuffer(16000 * 2 * 1.25))
    }
    stopMicCapture()
    setRecording(false)
    setExecutionStatus(prev => prev.status === 'listening' ? { status: 'idle' } : prev)
  }, [stopMicCapture])

  const reset = useCallback(() => {
    turnId.current++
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
