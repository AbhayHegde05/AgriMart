// Role Select Page (after verification)
import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { usePortalTheme } from '../../components/theme/PortalThemeProvider'
import { Tractor, Building2, CheckCircle2, Loader2, Sprout } from 'lucide-react'

export default function RoleSelect() {
  const { t } = useTranslation('common')
  const { user, profile, loading, createProfile, signOut } = useAuth()
  // Selecting a mode previews its portal theme across the whole viewport.
  const { setPreviewPortal } = usePortalTheme()

  const [selectedRole, setSelectedRole] = useState(null)
  const [saving, setSaving] = useState(false)

  const [error, setError] = useState('')

  const handleContinue = async () => {
    if (!selectedRole || !user || saving) return
    setError('')
    setSaving(true)
    try {
      await createProfile(selectedRole)
    } catch {
      setError(t('auth.saveWorkspaceFailed'))
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <Loader2 className="animate-spin w-8 h-8 text-canopy" strokeWidth={1.75} />
      </div>
    )
  }

  if (!user) return <Navigate to="/login" replace />
  if (profile?.role) return <Navigate to="/" replace />

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
      <div className="w-full max-w-md plane-1 p-7 sm:p-8 text-center space-y-6">
        <div>
          <div className="w-14 h-14 bg-canopy-tint rounded-2xl flex items-center justify-center mx-auto mb-4 border border-canopy/15">
            <Sprout className="w-7 h-7 text-canopy" strokeWidth={1.75} />
          </div>
          <h1 className="text-2xl font-display font-semibold text-loam">{t('auth.roleSelectTitle')}</h1>
          <p className="text-sm text-muted mt-1">{t('auth.roleSelectSubtitle')}</p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <button
            disabled={saving}
            aria-pressed={selectedRole === 'farmer'}
            onClick={() => { setSelectedRole('farmer'); setPreviewPortal('farmer') }}
            className={`p-5 rounded-xl border text-center transition-all ${
              selectedRole === 'farmer'
                ? 'border-canopy bg-canopy-tint'
                : 'border-hairline bg-surface hover:bg-oat'
            }`}
          >
            <Tractor className="mx-auto w-9 h-9 mb-2.5 text-canopy" strokeWidth={1.75} />
            <span className="block text-base font-semibold text-loam">{t('auth.farmer')}</span>
            <span className="text-xs text-muted">{t('auth.roleFarmerSell')}</span>
            {selectedRole === 'farmer' && (
              <CheckCircle2 className="mx-auto mt-2.5 w-5 h-5 text-canopy" strokeWidth={1.75} />
            )}
          </button>

          <button
            disabled={saving}
            aria-pressed={selectedRole === 'buyer'}
            onClick={() => { setSelectedRole('buyer'); setPreviewPortal('buyer') }}
            className={`p-5 rounded-xl border text-center transition-all ${
              selectedRole === 'buyer'
                ? 'border-canopy bg-canopy-tint'
                : 'border-hairline bg-surface hover:bg-oat'
            }`}
          >
            <Building2 className="mx-auto w-9 h-9 mb-2.5 text-terracotta" strokeWidth={1.75} />
            <span className="block text-base font-semibold text-loam">{t('auth.buyer')}</span>
            <span className="text-xs text-muted">{t('auth.roleBuyerProcure')}</span>
            {selectedRole === 'buyer' && (
              <CheckCircle2 className="mx-auto mt-2.5 w-5 h-5 text-canopy" strokeWidth={1.75} />
            )}
          </button>
        </div>

        {error && <p role="alert" className="text-sm text-status-dispute">{error}</p>}

        <button
          onClick={handleContinue}
          disabled={!selectedRole || saving}
          className="btn-canopy w-full py-3 text-sm disabled:opacity-50"
        >
          {saving ? (
            <>
              <Loader2 className="animate-spin w-4 h-4 mr-2" strokeWidth={1.75} />
              {t('auth.settingUp')}
            </>
          ) : t('actions.continue')}
        </button>

        <button onClick={signOut} disabled={saving} className="text-sm font-semibold text-canopy">
          {t('nav.signOut')}
        </button>
      </div>
    </div>
  )
}
