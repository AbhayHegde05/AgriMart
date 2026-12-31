import { supabase } from './supabaseClient.js'
import { API_BASE } from './api.js'
import kannada from '../i18n/locales/kn/common.json'
import preview from './kannada-preview.wav?url'

// Kannada speech, best accent first:
// 1. Bundled preview sample (exact example sentence only, instant).
// 2. Authenticated backend endpoint: Gemini neural -> Edge neural
//    (kn-IN-GaganNeural) -> local eSpeak, all server-side.
// 3. Unauthenticated local eSpeak endpoint (demo sessions / offline).
export async function fetchKannadaAudio(text, signal) {
  if (text === kannada.contact.example) {
    const sample = await fetch(preview, { signal })
    if (sample.ok && sample.headers.get('content-type')?.startsWith('audio/')) return sample.blob()
  }
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (token) {
    try {
      const response = await fetch(`${API_BASE}/voice/kannada-speech`, {
        method: 'POST', signal,
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      })
      if (response.ok && response.headers.get('content-type')?.startsWith('audio/')) return response.blob()
    } catch (error) {
      if (signal.aborted) throw error
    }
  }
  const local = await fetch(`${API_BASE}/voice/kannada-speech/local`, {
    method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  })
  if (local.ok && local.headers.get('content-type')?.startsWith('audio/')) return local.blob()
  throw new Error('Speech unavailable')
}
