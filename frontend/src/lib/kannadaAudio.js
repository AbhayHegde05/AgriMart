import { supabase } from './supabaseClient.js'
import { API_BASE } from './api.js'
import kannada from '../i18n/locales/kn/common.json'
import preview from './kannada-preview.wav?url'

export async function fetchKannadaAudio(text, signal) {
  if (text === kannada.contact.example) {
    const sample = await fetch(preview, { signal })
    if (sample.ok && sample.headers.get('content-type')?.startsWith('audio/')) return sample.blob()
  }
  try {
    const local = await fetch(`${API_BASE}/voice/kannada-speech/local`, {
      method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    if (local.ok && local.headers.get('content-type')?.startsWith('audio/')) return local.blob()
  } catch (error) {
    if (signal.aborted) throw error
  }
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new Error('Sign in to use online speech')
  const response = await fetch(`${API_BASE}/voice/kannada-speech`, {
    method: 'POST', signal,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  })
  if (!response.ok) throw new Error('Speech unavailable')
  return response.blob()
}
