// Login Page - Earth, Harvest & Trust Editorial UI with 1-click Demo Login
import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import {
  Mail, Lock, Eye, EyeOff, Sprout, ArrowLeft, ArrowRight,
  Loader2, AlertCircle, Tractor, Building2, Shield
} from 'lucide-react'
import LanguageSwitcher from '../../components/ui/LanguageSwitcher'

export default function Login() {
  const navigate = useNavigate()
  const { signIn } = useAuth()

  const [identifier, setIdentifier] = useState('')
  const DEFAULT_COUNTRY = import.meta.env.VITE_DEFAULT_COUNTRY_CODE || '91'
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSuccessfulSignIn = (userEmail, role) => {
    if (userEmail?.includes('farmer') || role === 'farmer') {
      navigate('/farmer/dashboard', { replace: true })
    } else if (userEmail?.includes('admin') || role === 'admin') {
      navigate('/admin/metrics', { replace: true })
    } else {
      navigate('/buyer/market', { replace: true })
    }
  }

  const handleDemoSignIn = async (email, role) => {
    setError('')
    setIdentifier(email)
    setPassword('demo123')
    setLoading(true)
    const { error: signInErr } = await signIn(email, 'demo123')
    if (signInErr) {
      setError(signInErr.message)
      setLoading(false)
    } else {
      handleSuccessfulSignIn(email, role)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    const { data, error: signInErr } = await signIn(identifier, password)
    if (signInErr) {
      setError(signInErr.message || 'Invalid credentials. Please try again.')
      setLoading(false)
    } else {
      handleSuccessfulSignIn(identifier, data?.user?.user_metadata?.role)
    }
  }

  return (
    <div className="min-h-screen bg-canvas flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <Link to="/" className="inline-flex items-center gap-2 text-muted hover:text-loam text-sm font-medium transition-colors">
            <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
            Back to Home
          </Link>
          <LanguageSwitcher />
        </div>

        <div className="plane-1 p-7 sm:p-8 space-y-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-canopy rounded-xl flex items-center justify-center">
              <Sprout className="w-5 h-5 text-white" strokeWidth={1.75} />
            </div>
            <div>
              <h1 className="font-display text-xl font-semibold text-loam leading-none">AgriMart</h1>
              <p className="text-xs text-muted mt-1">Direct Agricultural Commerce</p>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-display font-semibold text-loam">Welcome back</h2>
            <p className="text-sm text-muted mt-1">Sign in to access your marketplace workspace</p>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-3.5 bg-red-50 border border-red-200 rounded-xl text-status-dispute text-sm">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>{error}</span>
            </div>
          )}

          {/* 1-Click Demo Access */}
          <div className="p-4 bg-oat rounded-xl border border-hairline space-y-2.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              Instant Demo Access
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleDemoSignIn('farmer@demo.com', 'farmer')}
                className="p-2.5 bg-surface hover:bg-canopy-tint border border-hairline rounded-xl flex flex-col items-center gap-1.5 transition-colors"
              >
                <Tractor className="w-4 h-4 text-canopy" strokeWidth={1.75} />
                <span className="text-loam font-semibold text-xs">Farmer</span>
              </button>

              <button
                type="button"
                onClick={() => handleDemoSignIn('buyer@demo.com', 'buyer')}
                className="p-2.5 bg-surface hover:bg-canopy-tint border border-hairline rounded-xl flex flex-col items-center gap-1.5 transition-colors"
              >
                <Building2 className="w-4 h-4 text-terracotta" strokeWidth={1.75} />
                <span className="text-loam font-semibold text-xs">Buyer</span>
              </button>

              <button
                type="button"
                onClick={() => handleDemoSignIn('admin@demo.com', 'admin')}
                className="p-2.5 bg-surface hover:bg-canopy-tint border border-hairline rounded-xl flex flex-col items-center gap-1.5 transition-colors"
              >
                <Shield className="w-4 h-4 text-loam" strokeWidth={1.75} />
                <span className="text-loam font-semibold text-xs">Admin</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                Email or Phone Number
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" strokeWidth={1.75} />
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 bg-surface border border-hairline rounded-xl text-loam placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-canopy text-sm"
                  placeholder={`name@example.com or +${DEFAULT_COUNTRY}9876543210`}
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted" strokeWidth={1.75} />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 bg-surface border border-hairline rounded-xl text-loam placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-canopy text-sm"
                  placeholder="Enter your password"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted hover:text-loam"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" strokeWidth={1.75} /> : <Eye className="w-4 h-4" strokeWidth={1.75} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-canopy w-full py-3 text-sm gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                  Signing in...
                </>
              ) : (
                <>
                  Sign In to Dashboard
                  <ArrowRight className="w-4 h-4" strokeWidth={1.75} />
                </>
              )}
            </button>
          </form>

          <p className="text-center text-muted text-sm">
            New to AgriMart?{' '}
            <Link to="/register" className="text-canopy hover:underline font-semibold">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}
