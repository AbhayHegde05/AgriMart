// Inventory Manager - Editorial table with CropImage thumbnails and tabular numbers
import { useState, useEffect, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { Plus, Trash2, ToggleLeft, ToggleRight, Loader2, Package, Mic, Pencil, Check, X } from 'lucide-react'
import CropImage from '../../components/ui/CropImage'
import { GradeBadge, StatusBadge } from '../../components/ui/Badge'
import { translateCrop, translateDistrict, formatLocalizedNumber } from '../../lib/i18nData'
import { fetchMyListings, updateListingItem, deleteListingItem } from '../../lib/inventoryApi'

const DEMO_LISTINGS = [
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

function readLocalListings() {
  try {
    const stored = JSON.parse(localStorage.getItem('agrimart_custom_listings') || '[]')
    return Array.isArray(stored) ? stored : []
  } catch {
    return []
  }
}

function writeLocalListings(listings) {
  try {
    localStorage.setItem('agrimart_custom_listings', JSON.stringify(listings))
  } catch { /* storage unavailable — demo mode only */ }
}

export default function InventoryManager() {
  const { t, i18n } = useTranslation('farmer')
  const { t: tc } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const { profile, isDemo } = useAuth()
  const toast = useToast()
  const [listings, setListings] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [deleting, setDeleting] = useState(null)
  const [toggling, setToggling] = useState(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  const fetchListings = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    if (isDemo) {
      const stored = readLocalListings()
      setListings(stored.length ? stored : DEMO_LISTINGS)
      setLoading(false)
      return
    }
    if (!profile?.farmer_id) {
      setListings([])
      setLoading(false)
      return
    }
    try {
      setListings(await fetchMyListings())
    } catch (err) {
      console.warn('Failed to fetch listings:', err?.message)
      setListings([])
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }, [isDemo, profile?.farmer_id])

  useEffect(() => {
    fetchListings()
  }, [fetchListings])

  const handleToggle = async (listing) => {
    setToggling(listing.id)
    const nextActive = !listing.is_active
    try {
      if (isDemo) {
        const updated = listings.map((l) => (l.id === listing.id ? { ...l, is_active: nextActive } : l))
        setListings(updated)
        writeLocalListings(updated)
      } else {
        const saved = await updateListingItem(listing.id, { is_active: nextActive })
        setListings((prev) => prev.map((l) => (l.id === listing.id ? { ...l, ...saved } : l)))
      }
      toast.success(t('inventory.updatedToast'))
    } catch {
      toast.error(t('inventory.saveFailed'))
    } finally {
      setToggling(null)
    }
  }

  const handleDelete = async (id) => {
    setDeleting(id)
    try {
      if (isDemo) {
        const updated = listings.filter((l) => l.id !== id)
        setListings(updated)
        writeLocalListings(updated)
        toast.success(t('inventory.deletedToast'))
      } else {
        const result = await deleteListingItem(id)
        if (result?.mode === 'soft') {
          setListings((prev) => prev.map((l) => (l.id === id ? { ...l, is_active: false } : l)))
          toast.success(t('inventory.deletedSoftToast'))
        } else {
          setListings((prev) => prev.filter((l) => l.id !== id))
          toast.success(t('inventory.deletedToast'))
        }
      }
      setConfirmDeleteId(null)
    } catch {
      toast.error(t('inventory.saveFailed'))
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

      {loadFailed && (
        <div role="alert" className="plane-1 p-5 bg-status-dispute/5 border-status-dispute/20 flex items-center justify-between gap-3">
          <p className="text-sm text-status-dispute">{t('inventory.loadError')}</p>
          <button type="button" onClick={fetchListings} className="px-3 py-1.5 rounded-lg border border-status-dispute/30 bg-surface text-xs font-medium text-status-dispute shrink-0">
            {tc('actions.refresh')}
          </button>
        </div>
      )}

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
                      {confirmDeleteId === listing.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-status-dispute">{t('inventory.deleteConfirmShort')}</span>
                          <button
                            onClick={() => handleDelete(listing.id)}
                            disabled={deleting === listing.id}
                            className="p-2 text-accent-ink bg-status-dispute hover:opacity-90 rounded-lg transition-opacity disabled:opacity-50"
                            title={t('inventory.deleteListing')}
                            aria-label={t('inventory.deleteListing')}
                          >
                            {deleting === listing.id
                              ? <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                              : <Check className="w-4 h-4" strokeWidth={1.75} />}
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(null)}
                            disabled={deleting === listing.id}
                            className="p-2 text-muted hover:bg-oat rounded-lg transition-colors"
                            aria-label={tc('actions.cancel')}
                          >
                            <X className="w-4 h-4" strokeWidth={1.75} />
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={`/farmer/create-listing?edit=${listing.id}`}
                            className="p-2 text-muted hover:text-canopy hover:bg-canopy-tint rounded-lg transition-colors"
                            title={t('inventory.editListing')}
                            aria-label={t('inventory.editListing')}
                          >
                            <Pencil className="w-4 h-4" strokeWidth={1.75} />
                          </Link>
                          <button
                            onClick={() => handleToggle(listing)}
                            disabled={toggling === listing.id}
                            className="p-2 text-muted hover:text-canopy hover:bg-canopy-tint rounded-lg transition-colors"
                            title={t('inventory.toggleStatus')}
                            aria-label={t('inventory.toggleStatus')}
                          >
                            {toggling === listing.id ? (
                              <Loader2 className="w-5 h-5 animate-spin" strokeWidth={1.75} />
                            ) : listing.is_active ? (
                              <ToggleRight className="w-5 h-5 text-canopy" strokeWidth={1.75} />
                            ) : (
                              <ToggleLeft className="w-5 h-5 text-muted" strokeWidth={1.75} />
                            )}
                          </button>
                          <button
                            onClick={() => setConfirmDeleteId(listing.id)}
                            disabled={deleting === listing.id}
                            className="p-2 text-muted hover:text-status-dispute hover:bg-status-dispute-tint rounded-lg transition-colors"
                            title={t('inventory.deleteListing')}
                            aria-label={t('inventory.deleteListing')}
                          >
                            <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                          </button>
                        </div>
                      )}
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
