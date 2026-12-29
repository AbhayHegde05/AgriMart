// Role Select Page (after verification)
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { Tractor, Building2, CheckCircle2, Loader2, Sprout } from 'lucide-react'

export default function RoleSelect() {
  const { t } = useTranslation('common')
  const navigate = useNavigate()
  const { user, profile, loading, createProfile } = useAuth()

  const [selectedRole, setSelectedRole] = useState(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (profile?.role) {
      const redirectPath = profile.role === 'farmer'
        ? '/farmer/dashboard'
        : profile.role === 'buyer'
          ? '/buyer/market'
          : '/admin/metrics'
      navigate(redirectPath, { replace: true })
    }
  }, [profile, navigate])

  const handleContinue = async () => {
    if (!selectedRole || !user) return

    setSaving(true)
    try {
      await createProfile(selectedRole)
      const redirectPath = selectedRole === 'farmer'
        ? '/farmer/dashboard'
        : '/buyer/market'
      navigate(redirectPath, { replace: true })
    } catch (error) {
      console.error('Role selection failed:', error)
    }
    setSaving(false)
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center">
        <Loader2 className="animate-spin w-8 h-8 text-canopy" strokeWidth={1.75} />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
      <div className="w-full max-w-md plane-1 p-7 sm:p-8 text-center space-y-6">
        <div>
          <div className="w-14 h-14 bg-canopy-tint rounded-2xl flex items-center justify-center mx-auto mb-4 border border-canopy/15">
            <Sprout className="w-7 h-7 text-canopy" strokeWidth={1.75} />
          </div>
          <h1 className="text-2xl font-display font-semibold text-loam">Welcome to AgriMart</h1>
          <p className="text-sm text-muted mt-1">Select your primary workspace role to continue</p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={() => setSelectedRole('farmer')}
            className={`p-5 rounded-xl border text-center transition-all ${
              selectedRole === 'farmer'
                ? 'border-canopy bg-canopy-tint'
                : 'border-hairline bg-surface hover:bg-oat'
            }`}
          >
            <Tractor className="mx-auto w-9 h-9 mb-2.5 text-canopy" strokeWidth={1.75} />
            <span className="block text-base font-semibold text-loam">Farmer</span>
            <span className="text-xs text-muted">I sell produce</span>
            {selectedRole === 'farmer' && (
              <CheckCircle2 className="mx-auto mt-2.5 w-5 h-5 text-canopy" strokeWidth={1.75} />
            )}
          </button>

          <button
            onClick={() => setSelectedRole('buyer')}
            className={`p-5 rounded-xl border text-center transition-all ${
              selectedRole === 'buyer'
                ? 'border-canopy bg-canopy-tint'
                : 'border-hairline bg-surface hover:bg-oat'
            }`}
          >
            <Building2 className="mx-auto w-9 h-9 mb-2.5 text-terracotta" strokeWidth={1.75} />
            <span className="block text-base font-semibold text-loam">Buyer</span>
            <span className="text-xs text-muted">I procure produce</span>
            {selectedRole === 'buyer' && (
              <CheckCircle2 className="mx-auto mt-2.5 w-5 h-5 text-canopy" strokeWidth={1.75} />
            )}
          </button>
        </div>

        <button
          onClick={handleContinue}
          disabled={!selectedRole || saving}
          className="btn-canopy w-full py-3 text-sm disabled:opacity-50"
        >
          {saving ? (
            <>
              <Loader2 className="animate-spin w-4 h-4 mr-2" strokeWidth={1.75} />
              Setting up workspace...
            </>
          ) : 'Continue'}
        </button>

        <p className="text-xs text-muted">
          You can adjust profile preferences later in settings.
        </p>
      </div>
    </div>
  )
}
