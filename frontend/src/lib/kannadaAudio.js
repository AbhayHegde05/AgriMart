import { supabase } from './supabaseClient.js'
import { API_BASE } from './api.js'
import kannada from '../i18n/locales/kn/common.json'
import preview from './kannada-preview.wav?url'

// Speech audio in the requested language, best accent first:
// 1. Bundled preview sample (exact Kannada example sentence only, instant).
// 2. Authenticated backend endpoint /voice/speech: Gemini neural ->
//    Edge neural (en-IN/hi-IN/kn-IN Indian voices) -> local eSpeak.
// 3. Unauthenticated local eSpeak endpoint (Kannada demo sessions).
export async function fetchSpeechAudio(text, lang, signal) {
  if (lang === 'kn' && text === kannada.contact.example) {
    const sample = await fetch(preview, { signal })
    if (sample.ok && sample.headers.get('content-type')?.startsWith('audio/')) return sample.blob()
  }
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (token) {
    try {
      const response = await fetch(`${API_BASE}/voice/speech`, {
        method: 'POST', signal,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, language: lang }),
      })
      if (response.ok && response.headers.get('content-type')?.startsWith('audio/')) return response.blob()
    } catch (error) {
      if (signal.aborted) throw error
    }
  }
  if (lang === 'kn') {
    const local = await fetch(`${API_BASE}/voice/kannada-speech/local`, {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    if (local.ok && local.headers.get('content-type')?.startsWith('audio/')) return local.blob()
  }
  throw new Error('Speech unavailable')
}

export function fetchKannadaAudio(text, signal) {
  return fetchSpeechAudio(text, 'kn', signal)
}
