// Register Page - Earth, Harvest & Trust Editorial UI
import { useState } from 'react'
import { useNavigate, Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { usePortalTheme } from '../../components/theme/PortalThemeProvider'
import {
  Mail, Lock, Eye, EyeOff, Sprout, ArrowLeft, ArrowRight,
  Loader2, AlertCircle, Tractor, Building2, ShieldCheck
} from 'lucide-react'
import GoogleButton from './GoogleButton'
import LanguageSwitcher from '../../components/ui/LanguageSwitcher'

export default function Register() {
  const { t } = useTranslation('common')
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { signUp, loading: initializing } = useAuth()
  // Selecting a mode previews its portal theme across the whole viewport.
  const { setPreviewPortal } = usePortalTheme()

  const [role, setRole] = useState(searchParams.get('role') === 'farmer' ? 'farmer' : 'buyer')
  const [identifier, setIdentifier] = useState('')
  const DEFAULT_COUNTRY = import.meta.env.VITE_DEFAULT_COUNTRY_CODE || '91'
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const [googlePending, setGooglePending] = useState(false)
  const busy = initializing || loading || googlePending

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (busy) return
    setError('')

    if (password !== confirmPassword) {
      setError(t('auth.passwordsMismatch'))
      return
    }
    if (password.length < 6) {
      setError(t('auth.passwordTooShort'))
      return
    }

    setLoading(true)
    try {
      const { data, error } = await signUp(identifier, password, role)
      if (error) {
        setError(error.message || t('auth.registrationFailed'))
      } else if (data?.session) {
        navigate('/', { replace: true })
      } else {
        navigate('/verify', { replace: true, state: { identifier: data?.user?.phone || identifier.trim() } })
      }
    } catch {
      setError(t('auth.servicesUnreachable'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-canvas flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-muted hover:text-loam text-sm font-medium">
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            {t('nav.backHome')}
          </Link>
          <LanguageSwitcher />
        </div>

        <div className="plane-1 p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-canopy rounded-xl flex items-center justify-center">
              <Sprout className="w-5 h-5 text-accent-ink" strokeWidth={1.75} />
            </div>
            <div>
              <h1 className="font-display text-xl font-semibold text-loam leading-none">AgriMart</h1>
              <p className="text-xs text-muted mt-1">{t('auth.directFarmCommerce')}</p>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-display font-semibold text-loam">{t('auth.createAccount')}</h2>
            <p className="text-sm text-muted mt-1">{t('auth.choosePortalSubtitle')}</p>
          </div>

          {/* Role Selection */}
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={busy}
              aria-pressed={role === 'farmer'}
              onClick={() => { setRole('farmer'); setPreviewPortal('farmer') }}
              className={`p-4 rounded-xl border text-left transition-all ${
                role === 'farmer'
                  ? 'border-canopy bg-canopy-tint'
                  : 'border-hairline bg-surface hover:bg-oat'
              }`}
            >
              <Tractor className={`w-6 h-6 mb-2 ${role === 'farmer' ? 'text-canopy' : 'text-muted'}`} strokeWidth={1.75} />
              <span className="block font-semibold text-sm text-loam">{t('auth.farmer')}</span>
              <span className="text-xs text-muted">{t('auth.roleFarmerDesc')}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              aria-pressed={role === 'buyer'}
              onClick={() => { setRole('buyer'); setPreviewPortal('buyer') }}
              className={`p-4 rounded-xl border text-left transition-all ${
                role === 'buyer'
                  ? 'border-canopy bg-canopy-tint'
                  : 'border-hairline bg-surface hover:bg-oat'
              }`}
            >
              <Building2 className={`w-6 h-6 mb-2 ${role === 'buyer' ? 'text-canopy' : 'text-muted'}`} strokeWidth={1.75} />
              <span className="block font-semibold text-sm text-loam">{t('auth.buyer')}</span>
              <span className="text-xs text-muted">{t('auth.roleBuyerDesc')}</span>
            </button>
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2.5 p-3.5 bg-status-dispute-tint border border-status-dispute/25 rounded-xl text-status-dispute text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{error}</span>
            </div>
          )}

          <GoogleButton
            role={role}
            disabled={busy}
            pending={googlePending}
            setPending={setGooglePending}
            setError={setError}
          />

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="register-id" className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                {t('auth.emailOrPhone')}
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" strokeWidth={1.75} />
                <input
                  id="register-id"
                  autoComplete="username"
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-surface border border-hairline rounded-xl text-loam placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-canopy text-sm"
                  placeholder={t('auth.emailOrPhonePlaceholder', { code: DEFAULT_COUNTRY })}
                  required
                />
              </div>
            </div>

            <div>
              <label htmlFor="register-password" className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                {t('form.password')}
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" strokeWidth={1.75} />
                <input
                  id="register-password"
                  autoComplete="new-password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 bg-surface border border-hairline rounded-xl text-loam placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-canopy text-sm"
                  placeholder={t('auth.passwordMinLength')}
                  required
                />
                <button
                  type="button"
                  aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted hover:text-loam"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.75} /> : <Eye className="w-4 h-4" strokeWidth={1.75} />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="register-confirm" className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                {t('form.confirmPassword')}
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" strokeWidth={1.75} />
                <input
                  autoComplete="new-password"
                  type={showPassword ? 'text' : 'password'}
                  id="register-confirm"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-surface border border-hairline rounded-xl text-loam placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-canopy text-sm"
                  placeholder={t('auth.confirmYourPassword')}
                  required
                />
              </div>
            </div>

            <div className="flex items-start gap-2 text-xs text-muted py-0.5">
              <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-status-verified" strokeWidth={1.75} />
              <span>{t('auth.instantActivation')}</span>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="btn-canopy w-full py-3 text-sm gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                  {t('auth.creatingAccount')}
                </>
              ) : (
                <>
                  {t('auth.createRoleAccount', { role: t(role === 'farmer' ? 'auth.farmer' : 'auth.buyer') })}
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </>
              )}
            </button>
          </form>

          <p className="text-center text-muted text-sm">
            {t('auth.hasAccount')}{' '}
            <Link to="/login" className="text-canopy hover:underline font-semibold">
              {t('auth.signIn')}
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
