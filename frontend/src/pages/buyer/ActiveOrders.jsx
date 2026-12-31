// Buyer Portal — Active Orders & Escrow Release Manager
import { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { normalizeOrder, readOrderCache } from '../../lib/orderData'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge, Modal } from '../../components/ui'
import { fetchInvoice } from '../../lib/marketApi'
import { normalizeInvoice, downloadInvoice, printInvoice, formatMoney } from '../../lib/invoiceFormat'
import {
  translateCrop,
  translateDistrict,
  formatLocalizedNumber,
} from '../../lib/i18nData'
import {
  PackageCheck, Truck, ShieldCheck, CheckCircle2, MapPin, Eye, Lock, FileText, Printer, Download, CreditCard, Loader2, RotateCcw
} from 'lucide-react'
import { fetchPaymentConfig } from '../../lib/paymentsApi'
import { payOrderWithRazorpay } from '../../lib/razorpayCheckout'

const STATUS_STAGES = ['Pending', 'Accepted', 'Dispatched', 'Completed']

const DEMO_ORDERS = [
  {
    id: 'ORD-84210',
    crop_type: 'Tomato',
    qty: 120,
    price_per_kg: 24,
    total_amt: 2880,
    status: 'Dispatched',
    escrow_status: 'Locked',
    district: 'Kolar',
    farmer_name: 'Ramesh Gowda',
    created_at: new Date(Date.now() - 86400000).toISOString()
  },
  {
    id: 'ORD-84175',
    crop_type: 'Onion',
    qty: 200,
    price_per_kg: 28,
    total_amt: 5600,
    status: 'Accepted',
    escrow_status: 'Locked',
    district: 'Nashik',
    farmer_name: 'Suresh Patil',
    created_at: new Date(Date.now() - 172800000).toISOString()
  }
]

function ActiveOrders() {
  const { t, i18n } = useTranslation(['buyer', 'common'])
  const { t: td } = useTranslation('data')
  const { user } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [reorderingId, setReorderingId] = useState(null)

  const translateStatus = (status) => t(`common:status.${String(status || '').toLowerCase()}`, { defaultValue: status })
  const translateEscrowStatus = (status) => translateStatus(status || 'Locked')

  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [invoice, setInvoice] = useState(null)
  const [invoiceLoading, setInvoiceLoading] = useState(false)
  const [paymentsEnabled, setPaymentsEnabled] = useState(false)
  const [payingOrderId, setPayingOrderId] = useState(null)

  useEffect(() => {
    fetchOrders()
  }, [user?.id])

  useEffect(() => {
    let active = true
    fetchPaymentConfig().then((config) => {
      if (active) setPaymentsEnabled(Boolean(config?.enabled))
    })
    return () => { active = false }
  }, [])

  const handlePayWithRazorpay = async (order) => {
    setPayingOrderId(order.id)
    try {
      const result = await payOrderWithRazorpay(order, { prefill: { email: user?.email || '' } })
      if (result?.status === 'paid') {
        toast.success(t('orders.paymentSuccess'))
        await fetchOrders()
      } else if (result?.status !== 'dismissed') {
        toast.error(t('orders.paymentFailed'))
      }
    } finally {
      setPayingOrderId(null)
    }
  }

  const fetchOrders = async () => {
    setLoading(true)
    try {
      const localOrders = readOrderCache('agrimart_active_orders')

      let remoteOrders = []
      if (user?.id) {
        const { data, error } = await supabase
          .from('orders')
          .select('*, produce_listings(crop_type, price), farmers(full_name, district)')
          .eq('buyer_id', user.id)
          .order('created_at', { ascending: false })

        if (!error && data) {
          remoteOrders = data.map(normalizeOrder).map(row => ({
            id: row.id,
            listing_id: row.listing_id || data.find((d) => String(d.id) === String(row.id))?.listing_id || null,
            crop_type: row.produce_listings?.crop_type || t('common:defaults.produce'),
            qty: row.qty,
            price_per_kg: row.produce_listings?.price || Math.round(row.total_amt / (row.qty || 1)),
            total_amt: row.total_amt,
            status: row.status || 'Pending',
            escrow_status: row.status === 'Completed' ? 'Released' : 'Locked',
            district: row.farmers?.district || t('common:defaults.karnataka'),
            farmer_name: row.farmers?.full_name || t('common:defaults.verifiedFarmer'),
            created_at: row.created_at
          }))
        }
      }

      const remoteIds = new Set(remoteOrders.map(ord => String(ord.id)))
      const combined = [
        ...remoteOrders,
        ...localOrders.filter(ord => !remoteIds.has(String(ord.id)))
      ]
      setOrders(combined.length > 0 ? combined : DEMO_ORDERS)
    } catch {
      const localOrders = readOrderCache('agrimart_active_orders')
      setOrders(localOrders.length > 0 ? localOrders : DEMO_ORDERS)
    } finally {
      setLoading(false)
    }
  }

  const releaseEscrow = async (orderId) => {
    const updated = orders.map(ord =>
      String(ord.id) === String(orderId)
        ? { ...ord, status: 'Completed', escrow_status: 'Released' }
        : ord
    )
    setOrders(updated)
    try {
      const localRaw = localStorage.getItem('agrimart_active_orders')
      if (localRaw) {
        const localOrders = JSON.parse(localRaw)
        const updatedLocal = localOrders.map(ord =>
          String(ord.id) === String(orderId)
            ? { ...ord, status: 'Completed', escrow_status: 'Released' }
            : ord
        )
        localStorage.setItem('agrimart_active_orders', JSON.stringify(updatedLocal))
      }
    } catch {
      // Ignore malformed local cache
    }

    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(orderId))) {
      try {
        await supabase
          .from('orders')
          .update({ status: 'Completed' })
          .eq('id', orderId)
      } catch {
        // Offline / local fallback handled above
      }
    }

    toast.success(t('orders.releaseToast'))
    if (selectedOrder && String(selectedOrder.id) === String(orderId)) {
      setSelectedOrder({ ...selectedOrder, status: 'Completed', escrow_status: 'Released' })
    }
  }

  const handleReorder = async (order) => {
    if (reorderingId) return
    setReorderingId(order.id)
    try {
      let listing = null
      if (order.listing_id) {
        const { data } = await supabase
          .from('produce_listings')
          .select('*, farmers(full_name, district)')
          .eq('id', order.listing_id)
          .maybeSingle()
        listing = data
      }
      if (!listing) {
        toast.error(t('orders.reorderFailed'))
        return
      }
      const qty = Math.max(1, Math.min(Number(order.qty) || 50, Number(listing.qty_avail) || 50))
      const existing = readOrderCache('agrimart_cart_items')
      const filtered = existing.filter(item => String(item.listing_id ?? item.id) !== String(listing.id))
      const cartEntry = {
        id: listing.id,
        farmer_id: listing.farmer_id || listing.farmers?.id || null,
        crop_type: listing.crop_type,
        price: Number(listing.price),
        qty,
        qty_avail: listing.qty_avail,
        ai_grade: listing.ai_grade || 'A',
        district: listing.district || listing.farmers?.district || '',
        farmer_name: listing.farmers?.full_name || '',
        pooling_joined: false,
        buyer_id: user?.id || null,
      }
      localStorage.setItem('agrimart_cart_items', JSON.stringify([cartEntry, ...filtered]))
      toast.success(t('orders.reorderAdded', { crop: translateCrop(td, listing.crop_type) }))
      navigate('/buyer/cart')
    } catch {
      toast.error(t('orders.reorderFailed'))
    } finally {
      setReorderingId(null)
    }
  }

  const handleOpenInvoice = async (order) => {
    setInvoiceLoading(true)
    setInvoice(null)
    try {
      const raw = await fetchInvoice(order.id)
      const shaped = normalizeInvoice(raw)
      if (!shaped) throw new Error('degraded')
      setInvoice(shaped)
    } catch {
      toast.error(t('invoice.failed'))
    } finally {
      setInvoiceLoading(false)
    }
  }

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('orders.eyebrow')}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('orders.title')}</h1>
          <p className="text-sm text-muted mt-1">
            {t('orders.subtitle')}
          </p>
        </div>
        <Link to="/buyer/market" className="btn-canopy text-sm">
          {t('orders.orderMore')}
        </Link>
      </div>

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map(i => (
            <div key={i} className="plane-1 h-40 animate-pulse bg-oat/50" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="plane-1 p-12 text-center space-y-3">
          <PackageCheck className="w-10 h-10 text-muted mx-auto" strokeWidth={1.5} />
          <h3 className="font-display text-xl font-semibold text-loam">{t('orders.emptyTitle')}</h3>
          <p className="text-sm text-muted">{t('orders.emptyDesc')}</p>
          <Link to="/buyer/market" className="btn-canopy text-sm inline-block mt-2">
            {t('orders.exploreCatalogue')}
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const stageIdx = Math.max(0, STATUS_STAGES.indexOf(order.status || 'Pending'))
            return (
              <div key={order.id} className="plane-1 p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-muted num-tabular">
                        #{order.id}
                      </span>
                      <StatusBadge status={order.status || 'Pending'} />
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                        order.escrow_status === 'Released'
                          ? 'bg-status-verified/10 text-status-verified border-status-verified/20'
                          : 'bg-status-escrow/10 text-status-escrow border-status-escrow/20'
                      }`}>
                        {order.escrow_status === 'Released' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        ) : (
                          <Lock className="w-3.5 h-3.5" strokeWidth={1.75} />
                        )}
                        {t('orders.escrowStatus', { status: translateEscrowStatus(order.escrow_status) })}
                      </span>
                    </div>

                    <h3 className="font-display text-xl font-semibold text-loam">
                      {translateCrop(td, order.crop_type)} — <span className="font-mono num-tabular">{formatLocalizedNumber(order.qty, i18n.language)} {t('common:units.kg')}</span>
                    </h3>
                    <p className="text-xs text-muted flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                      {order.farmer_name} ({translateDistrict(td, order.district)})
                    </p>
                  </div>

                  <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2">
                    <p className="font-mono text-2xl font-bold text-loam num-tabular">
                      ₹{formatLocalizedNumber(order.total_amt || 0, i18n.language)}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedOrder(order)}
                        className="px-3 py-1.5 rounded-lg border border-hairline bg-surface hover:bg-oat text-xs font-medium text-loam inline-flex items-center gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                        {t('orders.details')}
                      </button>
                      <Link
                        to={`/buyer/orders/track/${order.id}`}
                        className="px-3 py-1.5 rounded-lg border border-hairline bg-oat hover:bg-hairline/60 text-xs font-medium text-loam inline-flex items-center gap-1.5"
                      >
                        <Truck className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                        {t('orders.track')}
                      </Link>
                      {paymentsEnabled && order.status !== 'Completed' && (
                        <button
                          type="button"
                          disabled={payingOrderId === order.id}
                          onClick={() => handlePayWithRazorpay(order)}
                          className="px-3 py-1.5 rounded-lg border border-hairline bg-oat hover:bg-hairline/60 text-xs font-medium text-loam inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          {payingOrderId === order.id
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                            : <CreditCard className="w-3.5 h-3.5" strokeWidth={1.75} />}
                          {t('orders.payWithRazorpay')}
                        </button>
                      )}
                      {order.status !== 'Completed' && (
                        <button
                          type="button"
                          onClick={() => releaseEscrow(order.id)}
                          className="btn-canopy text-xs px-3 py-1.5 inline-flex items-center gap-1.5"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" strokeWidth={1.75} />
                          {t('orders.confirmRelease')}
                        </button>
                      )}
                      {order.status === 'Completed' && (
                        <>
                        <button
                          type="button"
                          onClick={() => handleOpenInvoice(order)}
                          className="px-3 py-1.5 rounded-lg border border-hairline bg-oat hover:bg-hairline/60 text-xs font-medium text-loam inline-flex items-center gap-1.5"
                        >
                          <FileText className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                          {invoiceLoading ? t('invoice.loading') : t('invoice.download')}
                        </button>
                        <button
                          type="button"
                          disabled={reorderingId === order.id}
                          onClick={() => handleReorder(order)}
                          className="btn-canopy text-xs px-3 py-1.5 inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          {reorderingId === order.id
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                            : <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />}
                          {t('orders.reorder')}
                        </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Progress Stepper */}
                <div className="grid grid-cols-4 gap-2 pt-3 border-t border-hairline">
                  {STATUS_STAGES.map((stage, idx) => {
                    const completed = idx <= stageIdx
                    return (
                      <div key={stage} className="space-y-1.5">
                        <div className={`h-1.5 rounded-full transition-colors ${
                          completed ? 'bg-canopy' : 'bg-oat'
                        }`} />
                        <p className={`text-[11px] font-medium ${
                          completed ? 'text-loam' : 'text-muted'
                        }`}>
                          {translateStatus(stage)}
                        </p>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {selectedOrder && (
        <Modal
          isOpen={Boolean(selectedOrder)}
          onClose={() => setSelectedOrder(null)}
          title={t('orders.modalTitle', { id: selectedOrder.id })}
          size="md"
        >
          <div className="space-y-4 text-sm">
            <div className="p-4 rounded-xl bg-oat space-y-2">
              <div className="flex justify-between">
                <span className="text-muted">{t('orders.cropVariety')}</span>
                <span className="font-semibold text-loam">{translateCrop(td, selectedOrder.crop_type)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('orders.quantity')}</span>
                <span className="font-mono font-semibold text-loam num-tabular">{formatLocalizedNumber(selectedOrder.qty, i18n.language)} {t('common:units.kg')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('orders.unitPrice')}</span>
                <span className="font-mono text-loam num-tabular">₹{selectedOrder.price_per_kg ? formatLocalizedNumber(selectedOrder.price_per_kg, i18n.language) : '-'}/{t('common:units.kg')}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-hairline">
                <span className="font-semibold text-loam">{t('orders.escrowAmount')}</span>
                <span className="font-mono font-bold text-canopy num-tabular">
                  ₹{formatLocalizedNumber(selectedOrder.total_amt || 0, i18n.language)}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="px-4 py-2 rounded-lg border border-hairline text-xs font-medium text-loam hover:bg-oat"
              >
                {t('common:actions.close')}
              </button>
              {selectedOrder.status !== 'Completed' && (
                <button
                  type="button"
                  onClick={() => releaseEscrow(selectedOrder.id)}
                  className="btn-canopy text-xs px-4 py-2"
                >
                  {t('orders.confirmDeliveryRelease')}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
      {invoice && (
        <Modal
          isOpen={Boolean(invoice)}
          onClose={() => setInvoice(null)}
          title={t('invoice.modalTitle', { id: invoice.invoice_number })}
          size="md"
        >
          <div className="space-y-4 text-sm">
            <div className="p-4 rounded-xl bg-oat space-y-2">
              <div className="flex justify-between">
                <span className="text-muted">{t('invoice.orderLabel')}</span>
                <span className="font-mono font-semibold text-loam">{invoice.order_id}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('invoice.buyerLabel')}</span>
                <span className="font-semibold text-loam">{invoice.buyer_name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted">{t('invoice.farmerLabel')}</span>
                <span className="font-semibold text-loam">{invoice.farmer_name}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              {invoice.line_items.map((item, idx) => (
                <div key={`${item.description}-${idx}`} className="flex justify-between text-xs">
                  <span className="text-loam">{item.description} — {item.qty} {item.unit} × {formatMoney(item.price, invoice.currency)}</span>
                  <span className="font-mono text-loam num-tabular">{formatMoney(item.amount, invoice.currency)}</span>
                </div>
              ))}
            </div>

            <div className="p-4 rounded-xl bg-canvas border border-hairline space-y-1.5">
              <div className="flex justify-between text-xs">
                <span className="text-muted">{t('invoice.subtotal')}</span>
                <span className="font-mono text-loam num-tabular">{formatMoney(invoice.subtotal, invoice.currency)}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted">{t('invoice.taxes')}</span>
                <span className="font-mono text-loam num-tabular">{formatMoney(invoice.taxes, invoice.currency)}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-hairline">
                <span className="font-semibold text-loam">{t('invoice.total')}</span>
                <span className="font-mono text-lg font-bold text-canopy num-tabular">
                  {formatMoney(invoice.total, invoice.currency)}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInvoice(null)}
                className="px-4 py-2 rounded-lg border border-hairline text-xs font-medium text-loam hover:bg-oat"
              >
                {t('common:actions.close')}
              </button>
              <button
                type="button"
                onClick={() => printInvoice(invoice)}
                className="px-4 py-2 rounded-lg border border-hairline bg-surface hover:bg-oat text-xs font-medium text-loam inline-flex items-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                {t('invoice.print')}
              </button>
              <button
                type="button"
                onClick={() => downloadInvoice(invoice)}
                className="btn-canopy text-xs px-4 py-2 inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                {t('invoice.download')}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

export default ActiveOrders
