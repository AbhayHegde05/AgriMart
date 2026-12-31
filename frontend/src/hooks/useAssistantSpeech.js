import { useEffect, useRef, useState } from 'react'
import { LANG_BCP47, matchingVoices, preferredVoice, recognitionText } from '../lib/voiceLanguage'

export function useAssistantSpeech({ language, open, onText, onSubmit }) {
  const [voices, setVoices] = useState([])
  const [choices, setChoices] = useState({})
  const [isListening, setListening] = useState(false)
  const [isSpeaking, setSpeaking] = useState(false)
  const [warning, setWarning] = useState('')
  const recognition = useRef(null)
  const speech = useRef(null)
  const available = matchingVoices(voices, language)
  const chosen = available.find(voice => voice.voiceURI === choices[language])
  const voice = chosen || preferredVoice(available, language)

  useEffect(() => {
    if (!open) return
    const synth = window.speechSynthesis
    const update = () => setVoices(synth?.getVoices() || [])
    update()
    synth?.addEventListener('voiceschanged', update)
    setListening(false)
    setSpeaking(false)
    setWarning('')
    return () => {
      synth?.removeEventListener('voiceschanged', update)
      const current = recognition.current
      recognition.current = null
      current?.abort()
      if (speech.current) {
        speech.current = null
        synth?.cancel()
      }
    }
  }, [language, open])

  function stopSpeaking() {
    if (speech.current) {
      speech.current = null
      window.speechSynthesis?.cancel()
    }
    setSpeaking(false)
  }

  function chooseVoice(uri) {
    stopSpeaking()
    setWarning('')
    setChoices(prev => ({ ...prev, [language]: uri }))
  }

  function speakText(text, lang = language) {
    if (!open || recognition.current) return
    stopSpeaking()
    setWarning('')
    const synth = window.speechSynthesis
    const list = synth?.getVoices() || []
    const selected = matchingVoices(list, lang).find(item => item.voiceURI === choices[lang])
      || preferredVoice(list, lang)
    if (!synth || (list.length && !selected)) return setWarning('common:contact.noVoice')
    try {
      const words = text.replace(/[*#_`]/g, '').replace(/₹/g, { hi: ' रुपये ', kn: ' ರೂಪಾಯಿ ', en: ' rupees ' }[lang])
      const utterance = new SpeechSynthesisUtterance(words)
      if (selected) utterance.voice = selected
      utterance.lang = selected?.lang.replace('_', '-') || LANG_BCP47[lang]
      utterance.rate = lang === 'en' ? 0.96 : 0.92
      speech.current = utterance
      utterance.onend = utterance.onerror = event => {
        if (speech.current !== utterance) return
        speech.current = null
        setSpeaking(false)
        if (event.error) setWarning('common:contact.noVoice')
      }
      setSpeaking(true)
      synth.speak(utterance)
    } catch {
      speech.current = null
      setSpeaking(false)
      setWarning('common:contact.noVoice')
    }
  }

  function toggleListening() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Recognition) return setWarning('assistant.alerts.browserUnsupported')
    if (recognition.current) return recognition.current.stop()
    stopSpeaking()
    setWarning('')
    const rec = new Recognition()
    recognition.current = rec
    rec.interimResults = true
    rec.lang = voice?.lang.replace('_', '-') || LANG_BCP47[language]
    let result
    rec.onresult = event => {
      if (recognition.current !== rec) return
      result = recognitionText(event.results)
      onText(result.text)
    }
    rec.onend = () => {
      if (recognition.current !== rec) return
      recognition.current = null
      setListening(false)
      if (result?.final && result.text) onSubmit(result.text)
    }
    rec.onerror = event => {
      if (recognition.current !== rec) return
      recognition.current = null
      setListening(false)
      setWarning(event.error === 'not-allowed' ? 'assistant.alerts.micDenied' : 'assistant.alerts.micStartFailed')
    }
    try {
      rec.start()
      setListening(true)
    } catch { rec.onerror({}) }
  }

  return { isListening, isSpeaking, warning, speakText, stopSpeaking, toggleListening,
    available, selectedId: chosen?.voiceURI || '', chooseVoice, voice }
}
