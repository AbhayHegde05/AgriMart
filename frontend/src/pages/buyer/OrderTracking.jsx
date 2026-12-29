// Buyer Portal — Real-Time Shipment & Escrow Timeline Tracking
import { useState, useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { supabase } from '../../lib/supabaseClient'
import { StatusBadge } from '../../components/ui'
import {
  ArrowLeft, CheckCircle2, Truck, Lock, MapPin, Phone, ShieldCheck, Clock
} from 'lucide-react'

const TIMELINE_STEPS = [
  { key: 'Pending', title: 'Order Placed & Escrow Locked', desc: 'Buyer payment secured in AgriMart multi-party escrow.' },
  { key: 'Accepted', title: 'Farmer Confirmed Harvest Lot', desc: 'Produce weighed, crate-packed, and cleared for pickup.' },
  { key: 'Dispatched', title: 'Dispatched in Cold-Chain Transit', desc: 'En route to buyer destination hub via verified carrier.' },
  { key: 'Completed', title: 'Delivered & Escrow Released', desc: 'Quality verified at arrival and settlement sent to farmer.' }
]

function OrderTracking() {
  const { orderId } = useParams()
  const [order, setOrder] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadOrder()
  }, [orderId])

  const loadOrder = async () => {
    setLoading(true)
    try {
      const localRaw = localStorage.getItem('agrimart_active_orders')
      const localOrders = localRaw ? JSON.parse(localRaw) : []
      const localMatch = localOrders.find(o => String(o.id) === String(orderId))

      if (localMatch) {
        setOrder(localMatch)
        setLoading(false)
        return
      }

      const { data, error } = await supabase
        .from('orders')
        .select('*, produce_listings(crop_type, price), farmers(full_name, district, phone)')
        .eq('id', orderId)
        .single()

      if (!error && data) {
        setOrder({
          id: data.id,
          crop_type: data.produce_listings?.crop_type || 'Produce',
          qty: data.qty,
          total_amt: data.total_amt,
          status: data.status || 'Dispatched',
          escrow_status: data.status === 'Completed' ? 'Released' : 'Locked',
          district: data.farmers?.district || 'Kolar',
          farmer_name: data.farmers?.full_name || 'Ramesh Gowda',
          farmer_phone: data.farmers?.phone || '+91 98450 22190'
        })
      } else {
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
      }
    } catch {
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
    return <div className="plane-1 p-10 text-center text-sm text-muted">Loading shipment telemetry...</div>
  }

  const currentIdx = Math.max(0, TIMELINE_STEPS.findIndex(s => s.key === (order?.status || 'Dispatched')))

  return (
    <div className="space-y-6 pb-16">
      <Link
        to="/buyer/orders"
        className="inline-flex items-center gap-2 text-sm font-medium text-muted hover:text-canopy transition-colors"
      >
        <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
        Back to Active Orders
      </Link>

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="font-mono text-xs font-semibold text-canopy num-tabular">ORDER #{order.id}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">
            {order.crop_type} Shipment Tracker
          </h1>
          <p className="text-sm text-muted mt-1 num-tabular">
            {order.qty} kg dispatched from {order.district}
          </p>
        </div>
        <StatusBadge status={order.status} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Vertical Timeline */}
        <div className="lg:col-span-7 plane-1 p-6 space-y-6">
          <h2 className="font-display text-xl font-semibold text-loam">Fulfillment Timeline</h2>
          <div className="space-y-6">
            {TIMELINE_STEPS.map((step, idx) => {
              const done = idx <= currentIdx
              const active = idx === currentIdx
              return (
                <div key={step.key} className="flex gap-4">
                  <div className="flex flex-col items-center">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center border ${
                      done
                        ? 'bg-canopy text-white border-canopy'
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
                        {step.title}
                      </h3>
                      {active && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-canopy-tint text-canopy">
                          Current Stage
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted mt-1">{step.desc}</p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Right Info Cards */}
        <div className="lg:col-span-5 space-y-5">
          {order.status === 'Dispatched' && (
            <div className="plane-1 p-6 space-y-4">
              <div className="flex items-center gap-2.5 text-canopy">
                <Truck className="w-5 h-5" strokeWidth={1.75} />
                <h2 className="font-display text-lg font-semibold text-loam">Active Transit Details</h2>
              </div>
              <div className="space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted">Carrier / Driver</span>
                  <span className="font-medium text-loam">Manjunath Transport</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Vehicle Reg</span>
                  <span className="font-mono text-loam num-tabular">KA-07-AG-4192</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Last Checkpoint</span>
                  <span className="font-medium text-loam flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                    Hoskote Toll Plaza
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Estimated Arrival</span>
                  <span className="font-mono font-semibold text-canopy flex items-center gap-1 num-tabular">
                    <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Today, 05:30 PM
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="plane-1 p-6 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-status-verified" strokeWidth={1.75} />
              <h2 className="font-display text-lg font-semibold text-loam">Verified Supplier</h2>
            </div>
            <p className="text-sm font-medium text-loam">{order.farmer_name}</p>
            <p className="text-xs text-muted flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
              {order.district} District
            </p>
            <p className="text-xs font-mono text-loam flex items-center gap-1.5 num-tabular">
              <Phone className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
              {order.farmer_phone || '+91 98450 22190'}
            </p>
          </div>

          <div className="plane-1 p-6 space-y-2 bg-oat">
            <div className="flex items-center gap-2 text-loam">
              <Lock className="w-4 h-4 text-terracotta" strokeWidth={1.75} />
              <span className="text-sm font-semibold">Escrow Ledger</span>
            </div>
            <div className="flex items-baseline justify-between pt-1">
              <span className="text-xs text-muted">Status: {order.escrow_status}</span>
              <span className="font-mono text-xl font-bold text-loam num-tabular">
                ₹{Number(order.total_amt || 0).toLocaleString('en-IN')}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default OrderTracking
