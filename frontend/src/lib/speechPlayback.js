import { LANG_BCP47, matchingVoices, preferredVoice } from './voiceLanguage.js'

export function playSpeech({ text, lang, uri, rate, onDone, loadAudio }) {
  const synth = window.speechSynthesis
  const controller = new AbortController()
  const { signal } = controller
  let audio, url, utterance, timer
  const words = text.replace(/[*#_`]/g, '').replace(/₹/g, { hi: ' रुपये ', kn: ' ರೂಪಾಯಿ ', en: ' rupees ' }[lang])

  function stop() {
    if (signal.aborted) return
    controller.abort()
    clearTimeout(timer)
    if (utterance) synth.cancel()
    audio?.pause()
    if (url) URL.revokeObjectURL(url)
  }
  function finish(failed) {
    if (signal.aborted) return
    stop()
    onDone(failed)
  }
  async function fallback() {
    if (signal.aborted) return
    if (lang !== 'kn') return finish(true)
    try {
      const blob = await loadAudio(words, signal)
      if (signal.aborted) return
      url = URL.createObjectURL(blob)
      audio = new Audio(url)
      audio.onended = () => finish(false)
      audio.onerror = () => finish(true)
      await audio.play()
    } catch { finish(true) }
  }

  try {
    const list = synth?.getVoices() || []
    const selected = matchingVoices(list, lang).find(v => uri && v.voiceURI === uri) || preferredVoice(list, lang)
    if (!synth || (!selected && (lang === 'kn' || list.length))) {
      fallback()
      return stop
    }
    const item = new SpeechSynthesisUtterance(words)
    utterance = item
    if (selected) item.voice = selected
    item.lang = selected?.lang.replace('_', '-') || LANG_BCP47[lang]
    item.rate = rate
    item.onstart = () => clearTimeout(timer)
    item.onend = () => {
      if (!utterance) return
      utterance = null
      finish(false)
    }
    item.onerror = () => {
      if (!utterance) return
      utterance = null
      clearTimeout(timer)
      fallback()
    }
    if (lang === 'kn') timer = setTimeout(() => {
      utterance = null
      synth.cancel()
      fallback()
    }, 5000)
    synth.speak(item)
  } catch {
    clearTimeout(timer)
    fallback()
  }
  return stop
}
