// Buyer Portal — Real-Time Shipment & Escrow Timeline Tracking
import { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { paymentStatus } from '../../lib/payments'
import { normalizeOrder, readOrderCache } from '../../lib/orderData'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabaseClient'
import { StatusBadge, Modal } from '../../components/ui'
import { fetchInvoice } from '../../lib/marketApi'
import { fetchTransportByOrder } from '../../lib/transportApi'
import { formatCoordinate } from '../../lib/transport'
import { subscribeToOrder } from '../../lib/realtime'
import LiveTransportMap from '../../components/transport/LiveTransportMap'
import { normalizeInvoice, downloadInvoice, printInvoice, formatMoney } from '../../lib/invoiceFormat'
import {
  translateCrop,
  translateDistrict,
  translateHarvestDate,
  translateDataValue,
  formatLocalizedNumber,
  formatLocalizedDate,
} from '../../lib/i18nData'
import {
  ArrowLeft, CheckCircle2, Truck, Lock, MapPin, Phone, ShieldCheck, Clock,
  FileText, Printer, Download, AlertTriangle
} from 'lucide-react'

const TIMELINE_STEPS = ['Pending', 'Accepted', 'Dispatched', 'Completed']

function OrderTracking() {
  const { orderId } = useParams()
  const { t, i18n } = useTranslation(['buyer', 'common'])
  const { t: td } = useTranslation('data')
  const [order, setOrder] = useState(null)
  const [transport, setTransport] = useState(null)
  const [loading, setLoading] = useState(true)
  const [invoice, setInvoice] = useState(null)
  const [invoiceLoading, setInvoiceLoading] = useState(false)
  const { user, isDemo } = useAuth()
  const toast = useToast()
  const [disputeOpen, setDisputeOpen] = useState(false)
  const [disputeReason, setDisputeReason] = useState('')
  const [disputeEvidence, setDisputeEvidence] = useState('')
  const [disputeSubmitting, setDisputeSubmitting] = useState(false)

  const handleSubmitDispute = async () => {
    if (!order?.id || !disputeReason.trim() || disputeSubmitting) return
    setDisputeSubmitting(true)
    try {
      const { error } = await supabase.from('disputes').insert({
        order_id: order.id,
        raised_by: user?.id || null,
        reason: disputeReason.trim(),
        evidence_urls: disputeEvidence.trim() ? [disputeEvidence.trim()] : [],
        status: 'Open',
      })
      if (error) throw error
      toast.success(t('tracking.disputeSubmittedToast'))
      setDisputeOpen(false)
      setDisputeReason('')
      setDisputeEvidence('')
    } catch {
      toast.error(t('tracking.disputeFailedToast'))
    } finally {
      setDisputeSubmitting(false)
    }
  }

  const translateStatus = (status) => t(`common:status.${String(status || '').toLowerCase()}`, { defaultValue: status })

  useEffect(() => {
    loadOrder()
  }, [orderId])

  const loadTransport = async () => {
    const row = await fetchTransportByOrder(orderId)
    if (row) setTransport(row)
  }

  useEffect(() => { loadTransport() }, [orderId])

  // Refresh order + transport whenever Supabase reports a change to either.
  // Channel failures degrade silently via the shared realtime helper.
  useEffect(() => subscribeToOrder(supabase, orderId, () => {
    loadOrder()
    loadTransport()
  }), [orderId])

  const handleOpenInvoice = async () => {
    if (!order?.id) return
    setInvoiceLoading(true)
    setInvoice(null)
    try {
      const raw = await fetchInvoice(order.id)
      const shaped = normalizeInvoice(raw)
      if (!shaped) throw new Error('degraded')
      setInvoice(shaped)
    } catch {
      setInvoice(null)
    } finally {
      setInvoiceLoading(false)
    }
  }

  const loadOrder = async () => {
    setLoading(true)
    try {
      try {
        const { data, error } = await supabase
          .from('orders')
          .select('*, produce_listings(crop_type, price), farmers(full_name, district, phone), transactions(status, paid_at, razorpay_payment_id)')
          .eq('id', orderId)
          .single()

        if (!error && data) {
          const order = normalizeOrder(data)
          setOrder({
            id: data.id,
            crop_type: data.produce_listings?.crop_type || t('common:defaults.produce'),
            qty: order.qty,
            total_amt: order.total_amt,
            status: data.status || 'Dispatched',
            escrow_status: paymentStatus(data.transactions),
            district: data.farmers?.district || 'Kolar',
            farmer_name: data.farmers?.full_name || 'Ramesh Gowda',
            farmer_phone: data.farmers?.phone || '+91 98450 22190'
          })
          return
        }
      } catch {
        // Fall back to local cache below
      }

      if (!isDemo) return setOrder(null)
      const localOrders = readOrderCache('agrimart_active_orders')
      const localMatch = localOrders.find(o => String(o.id) === String(orderId))

      if (localMatch) {
        setOrder(localMatch)
        return
      }

      setOrder({
        id: orderId || 'ORD-84210',
        crop_type: 'Tomato',
        qty: 120,
        total_amt: 2880,
        status: 'Dispatched',
        escrow_status: 'Locked',
        district: 'Kolar',
        farmer_name: 'Ramesh Gowda',
        farmer_phone: '+91 98450 22190'
      })
    } finally {
      setLoading(false)
    }
  }

  if (loading) {
    return <div className="plane-1 p-10 text-center text-sm text-muted">{t('tracking.loading')}</div>
  }

  if (!order) return <Link to="/buyer/orders">{t('orders.loadFailed')} {t('tracking.backToOrders')}</Link>

  const currentIdx = Math.max(0, TIMELINE_STEPS.findIndex(s => s.toLowerCase() === String(order?.status || 'Dispatched').toLowerCase()))

  return (
    <div className="space-y-6 pb-16">
      <Link
        to="/buyer/orders"
        className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-canopy transition-colors"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
        {t('tracking.backToOrders')}
      </Link>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="font-mono text-xs font-semibold text-canopy num-tabular">{t('tracking.orderNumber', { id: order.id })}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">
            {t('tracking.shipmentTracker', { crop: translateCrop(td, order.crop_type) })}
          </h1>
          <p className="text-sm text-muted mt-1 num-tabular">
            {t('tracking.dispatchedFrom', {
              qty: formatLocalizedNumber(order.qty, i18n.language),
              unit: t('common:units.kg'),
              district: translateDistrict(td, order.district),
            })}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {order.status === 'Completed' && (
            <button
              type="button"
              onClick={handleOpenInvoice}
              className="px-3 py-1.5 rounded-lg border border-hairline bg-oat hover:bg-hairline/60 text-xs font-medium text-loam inline-flex items-center gap-1.5"
            >
              <FileText className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
              {invoiceLoading ? t('invoice.loading') : t('invoice.download')}
            </button>
          )}
          {order.status !== 'Pending' && (
            <button
              type="button"
              onClick={() => setDisputeOpen(true)}
              className="px-3 py-1.5 rounded-lg border border-status-dispute/30 bg-status-dispute/5 hover:bg-status-dispute/10 text-xs font-medium text-status-dispute inline-flex items-center gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-status-dispute" strokeWidth={1.75} />
              {t('tracking.raiseDispute')}
            </button>
          )}
          <StatusBadge status={order.status} />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Vertical Timeline */}
        <div className="lg:col-span-7 plane-1 p-6 space-y-6">
          <h2 className="font-display text-xl font-semibold text-loam">{t('tracking.timelineTitle')}</h2>
          <div className="space-y-6">
            {TIMELINE_STEPS.map((step, idx) => {
              const done = idx <= currentIdx
              const active = idx === currentIdx
              const stepKey = step.toLowerCase()
              return (
                <div key={step} className="flex gap-4">
                  <div className="flex flex-col items-center">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center border ${
                      done
                        ? 'bg-canopy text-accent-ink border-canopy'
                        : 'bg-oat text-muted border-hairline'
                    }`}>
                      <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                    </div>
                    {idx < TIMELINE_STEPS.length - 1 && (
                      <div className={`w-0.5 flex-1 my-1.5 ${done ? 'bg-canopy' : 'bg-hairline'}`} />
                    )}
                  </div>
                  <div className="pb-4">
                    <div className="flex items-center gap-2">
                      <h3 className={`text-sm font-semibold ${done ? 'text-loam' : 'text-muted'}`}>
                        {idx === 0 && order.escrow_status === 'Pending' ? translateStatus('Pending') : t(`tracking.steps.${stepKey}.title`)}
                      </h3>
                      {active && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-canopy-tint text-canopy">
                          {t('tracking.currentStage')}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted mt-1">{idx === 0 && order.escrow_status === 'Pending' ? t('orders.checkoutNote') : t(`tracking.steps.${stepKey}.desc`)}</p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Right Info Cards */}
        <div className="lg:col-span-5 space-y-5">
          {transport?.id && (
            <div className="plane-1 p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-canopy">
                <Truck className="w-5 h-5" strokeWidth={1.75} />
                <h2 className="font-display text-lg font-semibold text-loam">{t('tracking.liveTitle')}</h2>
                <StatusBadge status={Number.isNaN(Date.parse(transport.dispatch || '')) ? transport.dispatch : formatLocalizedDate(transport.dispatch, i18n.language)} size="sm" />
              </div>
              <LiveTransportMap latestLocation={transport.latest_location} locations={transport.locations} />
              <div className="space-y-2.5 text-sm">
                {(transport.driver || transport.plate_num) && (
                  <div className="flex justify-between">
                    <span className="text-muted">{t('tracking.liveDriver')}</span>
                    <span className="font-medium text-loam">{transport.driver}{transport.plate_num ? ` · ${transport.plate_num}` : ''}</span>
                  </div>
                )}
                {transport.latest_location && (
                  <div className="flex justify-between">
                    <span className="text-muted">{t('tracking.liveCoordinates')}</span>
                    <span className="font-mono text-loam num-tabular">
                      {formatCoordinate(transport.latest_location.lat)}, {formatCoordinate(transport.latest_location.lng)}
                    </span>
                  </div>
                )}
                {transport.last_location_at && (
                  <div className="flex justify-between">
                    <span className="text-muted">{t('tracking.liveUpdated')}</span>
                    <span className="font-medium text-loam flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                      {translateHarvestDate(td, new Date(transport.last_location_at).toLocaleString())}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {order.status === 'Dispatched' && !transport?.id && (
            <div className="plane-1 p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-canopy">
                <Truck className="w-5 h-5" strokeWidth={1.75} />
                <h2 className="font-display text-lg font-semibold text-loam">{t('tracking.transitTitle')}</h2>
              </div>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted">{t('tracking.carrier')}</span>
                  <span className="font-medium text-loam">{translateDataValue(td, 'logistics', 'Manjunath Transport')}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">{t('tracking.vehicleReg')}</span>
                  <span className="font-mono text-loam num-tabular">KA-07-AG-4192</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">{t('tracking.lastCheckpoint')}</span>
                  <span className="font-medium text-loam flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                    {translateDataValue(td, 'logistics', 'Hoskote Toll Plaza')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">{t('tracking.estimatedArrival')}</span>
                  <span className="font-mono font-semibold text-canopy flex items-center gap-1 num-tabular">
                    <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {translateHarvestDate(td, 'Today, 05:30 PM')}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="plane-1 p-6 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-status-verified" strokeWidth={1.75} />
              <h2 className="font-display text-lg font-semibold text-loam">{t('tracking.verifiedSupplier')}</h2>
            </div>
            <p className="text-sm font-medium text-loam">{order.farmer_name}</p>
            <p className="text-xs text-muted flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
              {t('tracking.districtLabel', { district: translateDistrict(td, order.district) })}
            </p>
            <p className="text-xs font-mono text-loam flex items-center gap-1.5 num-tabular">
              <Phone className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
              {order.farmer_phone || '+91 98450 22190'}
            </p>
          </div>

          <div className="plane-1 p-6 space-y-2 bg-oat">
            <div className="flex items-center gap-2 text-loam">
              <Lock className="w-4 h-4 text-terracotta" strokeWidth={1.75} />
              <span className="text-sm font-semibold">{t('tracking.escrowLedger')}</span>
            </div>
            <div className="flex items-baseline justify-between pt-1">
              <span className="text-xs text-muted">{t('tracking.escrowStatus', { status: translateStatus(order.escrow_status) })}</span>
              <span className="font-mono text-xl font-bold text-loam num-tabular">
                ₹{formatLocalizedNumber(order.total_amt || 0, i18n.language)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <Modal isOpen={disputeOpen} onClose={() => setDisputeOpen(false)} title={t('tracking.disputeModalTitle')}>
        <div className="space-y-4 text-sm">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('tracking.disputeReasonLabel')}
            </label>
            <textarea
              value={disputeReason}
              onChange={(e) => setDisputeReason(e.target.value)}
              rows={4}
              placeholder={t('tracking.disputeReasonPlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('tracking.disputeEvidenceLabel')}
            </label>
            <input
              type="url"
              value={disputeEvidence}
              onChange={(e) => setDisputeEvidence(e.target.value)}
              placeholder={t('tracking.disputeEvidencePlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline font-mono text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setDisputeOpen(false)}
              className="px-4 py-2 rounded-lg border border-hairline bg-surface text-xs font-semibold text-loam"
            >
              {t('common:actions.cancel')}
            </button>
            <button
              type="button"
              onClick={handleSubmitDispute}
              disabled={disputeSubmitting || !disputeReason.trim()}
              className="btn-canopy text-xs px-4 py-2 disabled:opacity-50"
            >
              {disputeSubmitting ? t('tracking.disputeSubmitting') : t('tracking.disputeSubmit')}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default OrderTracking
