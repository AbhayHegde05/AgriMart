// Inventory Manager - Editorial table with CropImage thumbnails and tabular numbers
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { Plus, Trash2, ToggleLeft, ToggleRight, Loader2, Package, Mic } from 'lucide-react'
import CropImage from '../../components/ui/CropImage'
import { GradeBadge, StatusBadge } from '../../components/ui/Badge'
import { translateCrop, translateDistrict, formatLocalizedNumber } from '../../lib/i18nData'

export default function InventoryManager() {
  const { t, i18n } = useTranslation('farmer')
  const { t: tc } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const { profile } = useAuth()
  const [listings, setListings] = useState([])
  const [loading, setLoading] = useState(true)
  const [deleting, setDeleting] = useState(null)
  const [toggling, setToggling] = useState(null)

  useEffect(() => {
    fetchListings()
  }, [profile])

  const fetchListings = async () => {
    let combined = []

    try {
      const stored = JSON.parse(localStorage.getItem('agrimart_custom_listings') || '[]')
      if (Array.isArray(stored)) {
        combined = [...stored]
      }
    } catch (e) {
      console.warn('Failed to read local listings:', e)
      localStorage.setItem('agrimart_custom_listings', '[]')
    }

    if (profile?.farmer_id) {
      try {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 5000)

        const { data, error } = await supabase
          .from('produce_listings')
          .select('*')
          .eq('farmer_id', profile.farmer_id)
          .order('created_at', { ascending: false })

        clearTimeout(timeoutId)

        if (!error && data?.length) {
          const ids = new Set(combined.map((c) => c.id))
          data.forEach((d) => {
            if (!ids.has(d.id)) combined.push(d)
          })
          localStorage.setItem('agrimart_custom_listings', JSON.stringify(combined))
        }
      } catch (err) {
        console.warn('Failed to fetch remote listings (using local only):', err.message)
      }
    }

    if (combined.length === 0) {
      combined = [
        {
          id: 'lst-demo-1',
          crop_type: 'Tomato',
          qty_avail: 500,
          qty_reserved: 0,
          price: 28,
          ai_grade: 'A',
          is_active: true,
          district: 'Bangalore Urban',
          pooling_enabled: false,
        },
        {
          id: 'lst-demo-2',
          crop_type: 'Rice',
          qty_avail: 1200,
          qty_reserved: 200,
          price: 44,
          ai_grade: 'A',
          is_active: true,
          district: 'Mandya',
          pooling_enabled: true,
          pooling_threshold: 1000,
        },
      ]
    }

    setListings(combined)
    setLoading(false)
  }

  const handleToggle = async (listing) => {
    setToggling(listing.id)
    try {
      const updatedListings = listings.map((l) =>
        l.id === listing.id ? { ...l, is_active: !l.is_active } : l
      )
      setListings(updatedListings)

      try {
        const stored = JSON.parse(localStorage.getItem('agrimart_custom_listings') || '[]')
        const updated = stored.map((l) =>
          l.id === listing.id ? { ...l, is_active: !l.is_active } : l
        )
        localStorage.setItem('agrimart_custom_listings', JSON.stringify(updated))
      } catch (e) {
        console.error('Failed to update local storage:', e)
      }

      if (profile?.farmer_id) {
        try {
          await supabase
            .from('produce_listings')
            .update({ is_active: !listing.is_active })
            .eq('id', listing.id)
        } catch (dbErr) {
          console.warn('Listing updated locally (backend sync failed):', dbErr.message)
        }
      }
    } finally {
      setToggling(null)
    }
  }

  const handleDelete = async (id) => {
    if (!confirm(t('inventory.deleteConfirm'))) return
    setDeleting(id)
    try {
      setListings((prev) => prev.filter((l) => l.id !== id))

      try {
        const stored = JSON.parse(localStorage.getItem('agrimart_custom_listings') || '[]')
        const updated = stored.filter((l) => l.id !== id)
        localStorage.setItem('agrimart_custom_listings', JSON.stringify(updated))
      } catch (e) {
        console.error('Failed to update local storage:', e)
      }

      if (profile?.farmer_id) {
        try {
          await supabase.from('produce_listings').delete().eq('id', id)
        } catch (dbErr) {
          console.warn('Listing deleted locally (backend sync failed):', dbErr.message)
        }
      }
    } finally {
      setDeleting(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="animate-spin w-7 h-7 text-canopy" strokeWidth={1.75} />
      </div>
    )
  }

  return (
    <div className="space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-display font-semibold text-loam">
            {t('inventory.title')}
          </h1>
          <p className="text-muted text-sm mt-1">
            {t('inventory.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            to="/farmer/kisan-vani"
            className="px-4 py-2.5 bg-surface hover:bg-oat border border-hairline text-loam font-semibold rounded-xl text-xs flex items-center gap-2 transition-colors"
          >
            <Mic className="w-4 h-4 text-terracotta" strokeWidth={1.75} /> {t('inventory.voiceAdd')}
          </Link>

          <Link to="/farmer/create-listing" className="btn-canopy text-xs px-4 py-2.5 gap-2">
            <Plus className="w-4 h-4" strokeWidth={1.75} /> {t('inventory.addListing')}
          </Link>
        </div>
      </div>

      <div className="plane-1 overflow-hidden">
        {listings.length === 0 ? (
          <div className="text-center py-14 px-6 space-y-4">
            <Package className="w-12 h-12 text-muted/50 mx-auto" strokeWidth={1.75} />
            <p className="text-muted text-sm">{t('inventory.noListings')}</p>
            <Link to="/farmer/kisan-vani" className="btn-canopy text-xs px-5 py-2.5 gap-2">
              <Mic className="w-4 h-4" strokeWidth={1.75} /> {t('inventory.addViaKisanVani')}
            </Link>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-oat border-b border-hairline text-[11px] font-semibold uppercase tracking-wider text-muted">
                  <th className="py-3.5 px-5">{t('inventory.crop')}</th>
                  <th className="py-3.5 px-4">{t('inventory.available')}</th>
                  <th className="py-3.5 px-4">{t('inventory.reserved')}</th>
                  <th className="py-3.5 px-4">{t('inventory.price')}</th>
                  <th className="py-3.5 px-4">{t('inventory.grade')}</th>
                  <th className="py-3.5 px-4">{t('inventory.status')}</th>
                  <th className="py-3.5 px-5 text-right">{t('inventory.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline text-sm">
                {listings.map((listing) => (
                  <tr key={listing.id} className="hover:bg-oat/40 transition-colors">
                    <td className="py-3.5 px-5">
                      <div className="flex items-center gap-3">
                        <CropImage
                          cropType={listing.crop_type}
                          aspectRatio="1/1"
                          className="w-11 h-11 rounded-lg shrink-0"
                        />
                        <div>
                          <p className="font-semibold text-loam">{translateCrop(td, listing.crop_type)}</p>
                          <p className="text-xs text-muted">{translateDistrict(td, listing.district || 'Bangalore Urban')}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 num-tabular font-semibold text-loam">{formatLocalizedNumber(listing.qty_avail, i18n.language)} {tc('units.kg')}</td>
                    <td className="py-3.5 px-4 num-tabular text-muted">{formatLocalizedNumber(listing.qty_reserved || 0, i18n.language)} {tc('units.kg')}</td>
                    <td className="py-3.5 px-4 num-tabular font-bold text-canopy">₹{formatLocalizedNumber(listing.price, i18n.language)}/{tc('units.kg')}</td>
                    <td className="py-3.5 px-4">
                      <GradeBadge grade={listing.ai_grade || 'A'} size="sm" />
                    </td>
                    <td className="py-3.5 px-4">
                      <StatusBadge status={listing.is_active ? 'active' : 'inactive'} size="sm" />
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => handleToggle(listing)}
                          disabled={toggling === listing.id}
                          className="p-2 text-muted hover:text-canopy hover:bg-canopy-tint rounded-lg transition-colors"
                          title={t('inventory.toggleStatus')}
                          aria-label={t('inventory.toggleStatus')}
                        >
                          {listing.is_active ? (
                            <ToggleRight className="w-5 h-5 text-canopy" strokeWidth={1.75} />
                          ) : (
                            <ToggleLeft className="w-5 h-5 text-muted" strokeWidth={1.75} />
                          )}
                        </button>
                        <button
                          onClick={() => handleDelete(listing.id)}
                          disabled={deleting === listing.id}
                          className="p-2 text-muted hover:text-status-dispute hover:bg-red-50 rounded-lg transition-colors"
                          title={t('inventory.deleteListing')}
                          aria-label={t('inventory.deleteListing')}
                        >
                          <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
