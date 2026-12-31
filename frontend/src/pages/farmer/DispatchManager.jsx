// DispatchManager - Farmer Delivery & Logistics Tracking
import { useState, useEffect } from 'react'
import { normalizeOrder } from '../../lib/orderData'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { Loader2, Truck, MapPin, CheckCircle2, Navigation } from 'lucide-react'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui/Badge'
import { translateCrop, translateDataValue, formatLocalizedNumber } from '../../lib/i18nData'
import { fetchTransportByOrder, recordTransportLocation, updateTransportStatus } from '../../lib/transportApi'
import { subscribeTable } from '../../lib/realtime'
import { supabase } from '../../lib/supabaseClient'

const DISPATCH_STATUSES = [
  { key: 'Picked Up', labelKey: 'dispatch.statuses.pickedUpLogistics' },
  { key: 'In Transit', labelKey: 'dispatch.statuses.inTransitHighway' },
  { key: 'Arrived', labelKey: 'dispatch.statuses.arrivedWarehouse' },
]

export default function DispatchManager() {
  const { t, i18n } = useTranslation('farmer')
  const { t: tc } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const { profile } = useAuth()
  const { success: showSuccess, error: showError } = useToast()

  const [dispatches, setDispatches] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchDispatches()
  }, [profile])

  useEffect(() => subscribeTable(supabase, { table: 'transports' }, () => { fetchDispatches() }), [profile?.farmer_id])

  const fetchDispatches = async () => {
    setLoading(true)
    let list = []

    try {
      const stored = JSON.parse(localStorage.getItem('agrimart_active_orders') || '[]')
      list = stored.map(normalizeOrder)
    } catch (e) {}

    if (list.length === 0) {
      list = [
        {
          id: 'ord-demo-101',
          crop_type: 'Tomato (Grade A)',
          quantity: 250,
          total_cost: 7000,
          status: 'Dispatched',
          buyer_name: 'Metro Cash & Carry',
          address: 'APMC Yard, Yeshwanthpur, Bangalore',
          driver: 'Sunil Kumar',
          plate_num: 'KA-04-E-8821',
          dispatch_status: 'In Transit',
          created_at: new Date().toISOString(),
        },
        {
          id: 'ord-demo-102',
          crop_type: 'Rice (Sona Masoori)',
          quantity: 500,
          total_cost: 22000,
          status: 'Accepted',
          buyer_name: 'Hotel Nandhini Group',
          address: 'Indiranagar 100ft Rd, Bangalore',
          driver: 'Ravi Teja',
          plate_num: 'KA-05-M-4412',
          dispatch_status: 'Picked Up',
          created_at: new Date(Date.now() - 86400000).toISOString(),
        },
      ]
      localStorage.setItem('agrimart_active_orders', JSON.stringify(list))
    }

    // Attach real transport rows when the backend has them (marketplace jobs).
    const enriched = await Promise.all(list.map(async (item) => {
      const transport = await fetchTransportByOrder(item.id)
      return transport?.id
        ? { ...item, transport_id: transport.id, dispatch_status: transport.dispatch || item.dispatch_status }
        : item
    }))

    setDispatches(enriched)
    setLoading(false)
  }

  const handleUpdateDispatch = async (orderId, updates) => {
    const current = dispatches.find((item) => item.id === orderId)
    const updated = dispatches.map((item) => {
      if (item.id === orderId) {
        const newObj = { ...item, ...updates }
        if (updates.dispatch_status === 'Arrived') {
          newObj.status = 'Completed'
        }
        return newObj
      }
      return item
    })

    setDispatches(updated)
    localStorage.setItem('agrimart_active_orders', JSON.stringify(updated))

    // Persist status to the backend transport row when one exists; the
    // backend also advances the linked order/job states.
    if (current?.transport_id && updates.dispatch_status) {
      await updateTransportStatus(current.transport_id, updates.dispatch_status)
    }
    showSuccess(t('dispatch.dispatchUpdated'))
  }

  const handleShareLocation = async (item) => {
    let transportId = item.transport_id
    if (!transportId) {
      const transport = await fetchTransportByOrder(item.id)
      transportId = transport?.id
    }
    if (!transportId || !navigator.geolocation) {
      showError(t('transportJobs.locationFailed'))
      return
    }
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const saved = await recordTransportLocation(transportId, {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        speed_kmh: pos.coords.speed != null ? Number(pos.coords.speed.toFixed(1)) : null,
        source: 'browser',
      })
      if (saved) showSuccess(t('transportJobs.locationShared'))
      else showError(t('transportJobs.locationFailed'))
    }, () => showError(t('transportJobs.locationFailed')), { enableHighAccuracy: true, timeout: 15000 })
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="animate-spin w-7 h-7 text-canopy" strokeWidth={1.75} />
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div>
        <h1 className="text-3xl font-display font-semibold text-loam">{t('dispatch.title')}</h1>
        <p className="text-muted text-sm mt-1">{t('dispatch.subtitle')}</p>
      </div>

      {dispatches.length === 0 ? (
        <div className="plane-1 p-12 text-center space-y-3">
          <Truck className="w-12 h-12 text-muted/50 mx-auto" strokeWidth={1.75} />
          <h3 className="text-lg font-semibold text-loam">{t('dispatch.emptyTitle')}</h3>
          <p className="text-muted text-sm">{t('dispatch.emptyDesc')}</p>
        </div>
      ) : (
        <div className="space-y-4">
          {dispatches.map((dispatch) => {
            const crop = translateCrop(
              td,
              dispatch.crop_type || dispatch.produce_listings?.crop_type || 'Tomato (Grade A)'
            )
            const buyerName = dispatch.buyer_name || dispatch.buyers?.full_name || tc('defaults.verifiedBuyer')
            const currentTransit = dispatch.dispatch_status || 'Picked Up'

            return (
              <div key={dispatch.id} className="plane-1 p-6 space-y-4">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-hairline pb-4">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <span className="num-tabular text-xs font-semibold text-muted">
                        {t('dispatch.orderLabel', { id: dispatch.id.slice(0, 10) })}
                      </span>
                      <StatusBadge status={dispatch.status} size="sm" />
                    </div>
                    <h3 className="font-semibold text-loam text-lg mt-1">{crop}</h3>
                  </div>

                  <div className="text-left sm:text-right">
                    <span className="text-xs text-muted font-medium block">{t('dispatch.escrowValue')}</span>
                    <span className="text-xl font-bold text-canopy num-tabular">
                      ₹{formatLocalizedNumber(dispatch.total_cost, i18n.language)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="p-3.5 bg-canvas rounded-xl border border-hairline space-y-1">
                    <p className="font-semibold text-muted uppercase text-[10px] tracking-wider">{t('dispatch.buyerDestination')}</p>
                    <p className="font-semibold text-loam text-sm">{buyerName}</p>
                    <p className="text-muted flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-canopy shrink-0" strokeWidth={1.75} />
                      {dispatch.address ? translateDataValue(td, 'logistics', dispatch.address) : t('dispatch.defaultAddress')}
                    </p>
                  </div>

                  <div className="p-3.5 bg-canvas rounded-xl border border-hairline space-y-1.5">
                    <p className="font-semibold text-muted uppercase text-[10px] tracking-wider">{t('dispatch.logisticsDriver')}</p>
                    <input
                      type="text"
                      value={dispatch.driver || ''}
                      onChange={(e) => handleUpdateDispatch(dispatch.id, { driver: e.target.value })}
                      placeholder={t('dispatch.driverPlaceholder')}
                      className="w-full px-3 py-1.5 bg-surface border border-hairline rounded-lg font-medium text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
                    />
                  </div>

                  <div className="p-3.5 bg-canvas rounded-xl border border-hairline space-y-1.5">
                    <p className="font-semibold text-muted uppercase text-[10px] tracking-wider">{t('dispatch.vehicleNumberLabel')}</p>
                    <input
                      type="text"
                      value={dispatch.plate_num || ''}
                      onChange={(e) => handleUpdateDispatch(dispatch.id, { plate_num: e.target.value })}
                      placeholder={t('dispatch.vehiclePlaceholder')}
                      className="w-full px-3 py-1.5 bg-surface border border-hairline rounded-lg num-tabular font-semibold text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pt-2">
                  <div className="flex items-center gap-2.5 w-full sm:w-auto">
                    <label className="text-xs font-semibold text-loam whitespace-nowrap">{t('dispatch.transitStage')}</label>
                    <select
                      value={currentTransit}
                      onChange={(e) => handleUpdateDispatch(dispatch.id, { dispatch_status: e.target.value })}
                      className="px-3.5 py-2 bg-surface font-semibold text-xs rounded-xl border border-hairline text-loam focus:outline-none focus:ring-2 focus:ring-canopy"
                    >
                      {DISPATCH_STATUSES.map((s) => (
                        <option key={s.key} value={s.key}>{t(s.labelKey)}</option>
                      ))}
                    </select>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleShareLocation(dispatch)}
                    className="px-3 py-2 bg-oat hover:bg-canopy-tint border border-hairline text-loam font-semibold text-xs rounded-xl inline-flex items-center gap-1.5"
                  >
                    <Navigation className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {t('transportJobs.shareLocation')}
                  </button>
                  {currentTransit === 'Arrived' && (
                    <span className="text-xs font-semibold text-status-verified flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} /> {t('dispatch.payoutUnlocked')}
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
