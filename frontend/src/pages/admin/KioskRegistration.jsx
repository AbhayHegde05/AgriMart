// Admin Portal — Village Collection Kiosk & Operator Registry
// Kiosks are loaded/created/updated via the FastAPI admin router
// (/admin/kiosks). Until the kiosks migration is applied the backend
// serves a process-local store and reports source="memory".
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../../components/ui/Toast'
import { Modal, StatusBadge } from '../../components/ui'
import { translateDistrict, translateDataValue } from '../../lib/i18nData'
import { fetchKiosks, createKiosk, updateKiosk } from '../../lib/adminApi'
import {
  MapPin, Plus, Phone, User, Edit3, Store
} from 'lucide-react'

const EMPTY_FORM = {
  name: '',
  district: '',
  address: '',
  latitude: '',
  longitude: '',
  operator_name: '',
  operator_phone: '',
  is_active: true
}

function KioskRegistration() {
  const { t } = useTranslation(['admin', 'common'])
  const { t: td } = useTranslation('data')
  const toast = useToast()
  const [kiosks, setKiosks] = useState([])
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [source, setSource] = useState(null)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [formData, setFormData] = useState(EMPTY_FORM)

  const loadKiosks = async () => {
    setLoading(true)
    setFailed(false)
    try {
      const result = await fetchKiosks()
      setKiosks(Array.isArray(result?.kiosks) ? result.kiosks : [])
      setSource(result?.source || null)
    } catch {
      setKiosks([])
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadKiosks() }, [])

  const openCreate = () => {
    setEditingId(null)
    setFormData(EMPTY_FORM)
    setModalOpen(true)
  }

  const openEdit = (kiosk) => {
    setEditingId(kiosk.id)
    setFormData({
      name: kiosk.name,
      district: kiosk.district,
      address: kiosk.address,
      latitude: kiosk.latitude,
      longitude: kiosk.longitude,
      operator_name: kiosk.operator_name,
      operator_phone: kiosk.operator_phone,
      is_active: kiosk.is_active
    })
    setModalOpen(true)
  }

  const handleSave = async (e) => {
    e.preventDefault()
    if (saving) return
    setSaving(true)
    try {
      if (editingId) {
        await updateKiosk(editingId, formData)
        toast.success(t('kiosks.updatedToast'))
      } else {
        await createKiosk(formData)
        toast.success(t('kiosks.registeredToast'))
      }
      setModalOpen(false)
      await loadKiosks()
    } catch {
      toast.error(t('kiosks.saveFailed'))
    } finally {
      setSaving(false)
    }
  }

  const toggleActive = async (kiosk) => {
    try {
      await updateKiosk(kiosk.id, { is_active: !kiosk.is_active })
      setKiosks(prev => prev.map(k => (k.id === kiosk.id ? { ...k, is_active: !k.is_active } : k)))
      toast.info(t('kiosks.statusToast'))
    } catch {
      toast.error(t('kiosks.saveFailed'))
    }
  }

  return (
    <div className="space-y-6 pb-16">
      <div className="border-b border-hairline pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('kiosks.eyebrow')}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('kiosks.title')}</h1>
          <p className="text-sm text-muted mt-1">
            {t('kiosks.subtitle')}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="btn-canopy text-sm inline-flex items-center gap-2"
        >
          <Plus className="w-4 h-4" strokeWidth={1.75} />
          {t('kiosks.register')}
        </button>
      </div>

      {failed && (
        <div role="alert" className="plane-1 p-5 bg-status-dispute/5 border-status-dispute/20 flex items-center justify-between gap-3">
          <p className="text-sm text-status-dispute">{t('kiosks.loadError')}</p>
          <button type="button" onClick={loadKiosks} className="px-3 py-1.5 rounded-lg border border-status-dispute/30 bg-surface text-xs font-medium text-status-dispute shrink-0">
            {t('common:actions.refresh')}
          </button>
        </div>
      )}

      {source === 'memory' && (
        <div className="plane-1 p-4 bg-oat flex items-center gap-2.5 text-xs text-muted">
          <Store className="w-4 h-4 text-terracotta shrink-0" strokeWidth={1.75} />
          <span>{t('kiosks.memoryNotice')}</span>
        </div>
      )}

      {loading ? (
        <div className="plane-1 p-10 text-center text-sm text-muted">{t('kiosks.loading')}</div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {kiosks.map((kiosk) => (
          <div key={kiosk.id} className="plane-1 p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-canopy-tint flex items-center justify-center text-canopy shrink-0">
                    <Store className="w-4 h-4" strokeWidth={1.75} />
                  </div>
                  <div>
                    <span className="font-mono text-[11px] font-semibold text-muted num-tabular">{kiosk.id}</span>
                    <h3 className="font-display text-lg font-semibold text-loam leading-snug">{translateDataValue(td, 'kiosks', kiosk.name)}</h3>
                  </div>
                </div>
                <StatusBadge status={kiosk.is_active ? 'Active' : 'Inactive'} />
              </div>

              <div className="space-y-1.5 text-xs text-muted">
                <p className="flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-canopy shrink-0 mt-0.5" strokeWidth={1.75} />
                  <span>{translateDataValue(td, 'kiosks', kiosk.address)} ({translateDistrict(td, kiosk.district)})</span>
                </p>
                <p className="flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-canopy shrink-0" strokeWidth={1.75} />
                  <span>{t('kiosks.operator')}: {kiosk.operator_name}</span>
                </p>
                <p className="flex items-center gap-1.5 font-mono num-tabular">
                  <Phone className="w-3.5 h-3.5 text-canopy shrink-0" strokeWidth={1.75} />
                  <span>{kiosk.operator_phone}</span>
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-hairline flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => toggleActive(kiosk)}
                className="text-xs font-medium text-canopy hover:underline"
              >
                {kiosk.is_active ? t('kiosks.deactivate') : t('kiosks.activate')}
              </button>
              <button
                type="button"
                onClick={() => openEdit(kiosk)}
                className="px-3 py-1.5 rounded-lg border border-hairline bg-surface hover:bg-oat text-xs font-medium text-loam inline-flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" strokeWidth={1.75} />
                {t('common:actions.edit')}
              </button>
            </div>
          </div>
        ))}
      </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? t('kiosks.editTitle', { id: editingId }) : t('kiosks.createTitle')}
        size="md"
      >
        <form onSubmit={handleSave} className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">{t('kiosks.form.name')}</label>
              <input
                type="text"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-loam focus:outline-none focus:border-canopy"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">{t('kiosks.form.district')}</label>
              <input
                type="text"
                required
                value={formData.district}
                onChange={(e) => setFormData({ ...formData, district: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-loam focus:outline-none focus:border-canopy"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">{t('kiosks.form.address')}</label>
            <input
              type="text"
              required
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-loam focus:outline-none focus:border-canopy"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">{t('kiosks.form.latitude')}</label>
              <input
                type="text"
                value={formData.latitude}
                onChange={(e) => setFormData({ ...formData, latitude: e.target.value })}
                placeholder="13.1362"
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline font-mono text-loam focus:outline-none focus:border-canopy"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">{t('kiosks.form.longitude')}</label>
              <input
                type="text"
                value={formData.longitude}
                onChange={(e) => setFormData({ ...formData, longitude: e.target.value })}
                placeholder="78.1291"
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline font-mono text-loam focus:outline-none focus:border-canopy"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">{t('kiosks.form.operatorName')}</label>
              <input
                type="text"
                required
                value={formData.operator_name}
                onChange={(e) => setFormData({ ...formData, operator_name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline text-loam focus:outline-none focus:border-canopy"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1">{t('kiosks.form.operatorPhone')}</label>
              <input
                type="text"
                required
                value={formData.operator_phone}
                onChange={(e) => setFormData({ ...formData, operator_phone: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-canvas border border-hairline font-mono text-loam focus:outline-none focus:border-canopy"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-hairline">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-lg border border-hairline text-xs font-medium text-loam hover:bg-oat"
            >
              {t('common:actions.cancel')}
            </button>
            <button type="submit" disabled={saving} className="btn-canopy text-xs px-4 py-2 disabled:opacity-50">
              {editingId ? t('kiosks.saveChanges') : t('kiosks.register')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default KioskRegistration
