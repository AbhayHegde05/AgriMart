// Verify Page - Earth, Harvest & Trust Editorial UI
import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import { Loader2, ShieldCheck } from 'lucide-react'

export default function Verify() {
  const location = useLocation()
  const navigate = useNavigate()
  const identifier = location.state?.identifier
  const isEmail = identifier?.includes('@')

  const [code, setCode] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleVerify = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const payload = isEmail
        ? { email: identifier, token: code, type: 'email' }
        : { phone: identifier, token: code, type: 'sms' }

      const { error: err } = await supabase.auth.verifyOtp(payload)
      if (err) throw err
      navigate('/role-select', { replace: true })
    } catch (err) {
      console.error('Verification failed:', err)
      setError(err.error_description || err.message || 'Verification failed')
    } finally {
      setLoading(false)
    }
  }

  if (!identifier) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
        <div className="plane-1 p-6 max-w-md w-full text-center">
          <p className="text-sm text-muted">No account details provided. Please start registration again.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
      <div className="w-full max-w-md plane-1 p-7 text-center space-y-5">
        <div className="w-12 h-12 bg-canopy-tint rounded-xl flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6 text-canopy" strokeWidth={1.75} />
        </div>
        <div>
          <h2 className="text-2xl font-display font-semibold text-loam">Verify your account</h2>
          <p className="text-sm text-muted mt-1">
            {isEmail ? 'Open the confirmation link or enter the code sent to ' : 'Enter the code sent to '}
            <span className="font-semibold text-loam">{identifier}</span>
          </p>
        </div>

        {error && (
          <div className="p-3 bg-red-50 border border-red-200 text-status-dispute rounded-xl text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleVerify} className="space-y-4">
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="w-full px-4 py-3 bg-surface border border-hairline rounded-xl text-center text-lg num-tabular tracking-widest text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
            placeholder="000000"
            required
          />

          <button type="submit" className="btn-canopy w-full py-3 text-sm" disabled={loading}>
            {loading ? (
              <>
                <Loader2 className="animate-spin w-4 h-4 mr-2" strokeWidth={1.75} />
                Verifying...
              </>
            ) : 'Verify Account'}
          </button>
        </form>

        <p className="text-xs text-muted">
          Already confirmed? <Link to="/login" className="font-semibold text-canopy">Sign in</Link>
        </p>
      </div>
    </div>
  )
}
