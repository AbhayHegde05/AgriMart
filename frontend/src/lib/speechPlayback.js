import { LANG_BCP47, matchingVoices, preferredVoice } from './voiceLanguage.js'

// Speech playback with two engines:
// - Kannada: backend TTS audio first (eSpeak worker / Gemini). Browser
//   Kannada voices are often missing, and the previous synth-first path
//   could hang silently or get cancelled by its own watchdog timer.
// - Other languages: browser speechSynthesis voices; Kannada backend
//   audio is the fallback when synthesis errors or no voice exists.
// Backend audio playback retries on the next user gesture when the
// browser's autoplay policy rejects play() after the async fetch.

export function playSpeech({ text, lang, uri, rate, onDone, loadAudio }) {
  const synth = window.speechSynthesis
  const controller = new AbortController()
  const { signal } = controller
  let audio, url, utterance, retryHandlers = []

  const words = text.replace(/[*#_`]/g, '').replace(/₹/g, { hi: ' रुपये ', kn: ' ರೂಪಾಯಿ ', en: ' rupees ' }[lang])

  function stop() {
    if (signal.aborted) return
    controller.abort()
    for (const [event, fn] of retryHandlers) window.removeEventListener(event, fn)
    retryHandlers = []
    if (utterance) synth?.cancel()
    audio?.pause()
    if (url) URL.revokeObjectURL(url)
  }

  function finish(failed) {
    if (signal.aborted) return
    stop()
    onDone(failed)
  }

  function playAudioBlob(blob) {
    url = URL.createObjectURL(blob)
    audio = new Audio(url)
    audio.onended = () => finish(false)
    audio.onerror = () => finish(true)
    audio.play().catch(() => {
      if (signal.aborted) return
      // Autoplay policy: the async fetch broke the user-gesture chain.
      // Retry once on the next interaction instead of failing silently.
      const retry = () => {
        for (const [event, fn] of retryHandlers) window.removeEventListener(event, fn)
        retryHandlers = []
        audio.play().catch(() => finish(true))
      }
      retryHandlers = [['pointerdown', retry], ['keydown', retry]]
      for (const [event, fn] of retryHandlers) window.addEventListener(event, fn)
    })
  }

  async function playBackendAudio() {
    if (signal.aborted) return
    try {
      const blob = await loadAudio(words, signal, lang)
      if (signal.aborted) return
      playAudioBlob(blob)
    } catch {
      if (!signal.aborted) playSynth()
    }
  }

  function playSynth() {
    if (signal.aborted) return
    try {
      const list = synth?.getVoices() || []
      const selected = matchingVoices(list, lang).find(v => uri && v.voiceURI === uri) || preferredVoice(list, lang)
      if (!synth || !selected) { return finish(true) }
      const item = new SpeechSynthesisUtterance(words)
      utterance = item
      item.voice = selected
      item.lang = selected.lang.replace('_', '-') || LANG_BCP47[lang]
      item.rate = rate
      item.onend = () => {
        if (!utterance) return
        utterance = null
        finish(false)
      }
      item.onerror = () => {
        if (!utterance) return
        utterance = null
        finish(true)
      }
      synth.speak(item)
    } catch {
      finish(true)
    }
  }

  // Backend neural voices (Indian accents for en/hi/kn) first whenever a
  // loader is available; browser voices are only a fallback — their
  // accents are often robotic or missing for Indian languages.
  if (loadAudio) {
    playBackendAudio()
  } else {
    playSynth()
  }
  return stop
}
