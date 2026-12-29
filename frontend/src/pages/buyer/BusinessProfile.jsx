// Buyer Portal — Business Profile & Procurement Account Settings
import { useState, useEffect } from 'react'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { Building2, ShieldCheck, Save, CheckCircle2, MapPin } from 'lucide-react'

const BUYER_TYPES = ['Consumer', 'Retailer', 'Wholesaler']

function BusinessProfile() {
  const { user, profile, updateProfile } = useAuth()
  const toast = useToast()

  const [formData, setFormData] = useState({
    full_name: '',
    buyer_type: 'Wholesaler',
    biz_name: '',
    gstin: '',
    address: ''
  })
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (profile) {
      setFormData({
        full_name: profile.full_name || '',
        buyer_type: profile.buyer_type || 'Wholesaler',
        biz_name: profile.biz_name || '',
        gstin: profile.gstin || '',
        address: profile.address || ''
      })
    }
  }, [profile])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      await updateProfile(formData)
      toast.success('Business profile updated successfully.')
    } catch {
      toast.error('Failed to save business profile changes.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-3xl space-y-6 pb-16">
      <div className="border-b border-hairline pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">Account Settings</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">Business Profile</h1>
          <p className="text-sm text-muted mt-1">
            Maintain KYC and delivery credentials for B2B wholesale invoicing and escrow settlement.
          </p>
        </div>

        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-canopy-tint text-canopy border border-canopy/20 text-xs font-semibold">
          {profile?.is_verified ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-status-verified" strokeWidth={1.75} />
              Verified Buyer
            </>
          ) : (
            <>
              <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
              Standard Account
            </>
          )}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="plane-1 p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              Authorized Contact Name
            </label>
            <input
              type="text"
              required
              value={formData.full_name}
              onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
              placeholder="Full name"
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              Buyer Classification
            </label>
            <select
              value={formData.buyer_type}
              onChange={(e) => setFormData({ ...formData, buyer_type: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            >
              {BUYER_TYPES.map((type) => (
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              <span className="inline-flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                Registered Business / Store Name
              </span>
            </label>
            <input
              type="text"
              value={formData.biz_name}
              onChange={(e) => setFormData({ ...formData, biz_name: e.target.value })}
              placeholder="e.g. Sahyadri Fresh Mart Pvt Ltd"
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              GSTIN (Optional for B2C)
            </label>
            <input
              type="text"
              value={formData.gstin}
              onChange={(e) => setFormData({ ...formData, gstin: e.target.value.toUpperCase() })}
              placeholder="29ABCDE1234F1Z5"
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline font-mono text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
              Delivery Warehouse / Mandi Address
            </span>
          </label>
          <textarea
            rows={3}
            value={formData.address}
            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
            placeholder="Street address, APMC yard bay, city, PIN code"
            className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
          />
        </div>

        <div className="pt-3 border-t border-hairline flex items-center justify-between">
          <span className="text-xs text-muted">
            Signed in as <span className="font-mono text-loam">{user?.email || 'buyer@agrimart.in'}</span>
          </span>
          <button
            type="submit"
            disabled={saving}
            className="btn-canopy text-sm inline-flex items-center gap-2 disabled:opacity-60"
          >
            <Save className="w-4 h-4" strokeWidth={1.75} />
            <span>{saving ? 'Saving...' : 'Save Business Profile'}</span>
          </button>
        </div>
      </form>
    </div>
  )
}

export default BusinessProfile
