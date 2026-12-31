import { fetchSpeechAudio } from '../lib/kannadaAudio'
import { playSpeech } from '../lib/speechPlayback'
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
      speech.current?.()
      speech.current = null
    }
  }, [language, open])

  function stopSpeaking() {
    speech.current?.()
    speech.current = null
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
    setSpeaking(true)
    speech.current = playSpeech({
      loadAudio: (text, signal, lang) => fetchSpeechAudio(text, lang, signal),
      text, lang, uri: choices[lang], rate: lang === 'en' ? 0.96 : 0.92,
      onDone: failed => {
        speech.current = null
        setSpeaking(false)
        if (failed) setWarning('common:contact.noVoice')
      },
    })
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
    rec.lang = LANG_BCP47[language]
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
