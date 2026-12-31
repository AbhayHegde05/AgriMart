import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2 } from 'lucide-react'
import { useAuth } from '../../hooks/useAuth'

export default function GoogleButton({ role, disabled, pending, setPending, setError }) {
  const { t } = useTranslation('common')
  const { signInWithGoogle } = useAuth()

  // Going back from the provider can restore the page from the browser cache.
  useEffect(() => {
    const reset = event => { if (event.persisted) setPending(false) }
    window.addEventListener('pageshow', reset)
    return () => window.removeEventListener('pageshow', reset)
  }, [setPending])

  async function handleGoogle() {
    setError('')
    setPending(true)
    try {
      await signInWithGoogle(role)
    } catch (error) {
      setError(error.message || t('auth.googleStartFailed'))
      setPending(false)
    }
  }

  if (import.meta.env.MODE === 'local-review') {
    return <p className="text-center text-sm text-muted">{t('auth.googleWebOnly')}</p>
  }

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={handleGoogle}
        disabled={disabled}
        aria-busy={pending}
        className="flex min-h-11 w-full items-center justify-center gap-3 rounded-xl border border-[#747775] bg-white px-4 py-3 text-sm font-medium text-[#1f1f1f] transition-colors hover:bg-stone-50 focus-visible:ring-2 focus-visible:ring-canopy disabled:opacity-60"
      >
        {pending ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : (
          <svg viewBox="0 0 48 48" className="h-5 w-5" aria-hidden="true">
            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" />
            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6C44.4 38.02 46.98 31.84 46.98 24.55Z" />
            <path fill="#FBBC05" d="M10.53 28.59a14.44 14.44 0 0 1 0-9.18l-7.98-6.19a24.02 24.02 0 0 0 0 21.56l7.98-6.19Z" />
            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" />
          </svg>
        )}
        {pending ? t('auth.connectingGoogle') : t('auth.continueWithGoogle')}
      </button>
      <div className="flex items-center gap-3 text-xs text-muted">
        <span className="h-px flex-1 bg-hairline" />
        {t('auth.orUseEmailPhone')}
        <span className="h-px flex-1 bg-hairline" />
      </div>
    </div>
  )
}
