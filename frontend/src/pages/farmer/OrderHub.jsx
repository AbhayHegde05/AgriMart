// OrderHub - Farmer Order Dispatch & Fulfillment Hub
import { useState, useEffect } from 'react'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { Loader2, Package, Truck, ArrowRight } from 'lucide-react'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui/Badge'

const TABS = [
  { key: 'All', label: 'All Orders' },
  { key: 'Pending', label: 'Pending Approval' },
  { key: 'Accepted', label: 'Accepted (Escrow Locked)' },
  { key: 'Dispatched', label: 'In Transit' },
  { key: 'Completed', label: 'Completed' },
]

export default function OrderHub() {
  const { profile } = useAuth()
  const { success: showSuccess } = useToast()
  const [activeTab, setActiveTab] = useState('All')
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchOrders()
  }, [profile, activeTab])

  const fetchOrders = async () => {
    setLoading(true)
    let list = []

    try {
      const stored = JSON.parse(localStorage.getItem('agrimart_active_orders') || '[]')
      if (Array.isArray(stored)) {
        list = stored.filter(
          (o) => !profile?.farmer_id || !o.farmer_id || String(o.farmer_id) === String(profile.farmer_id)
        )
      }
    } catch (e) {
      localStorage.setItem('agrimart_active_orders', '[]')
    }

    if (profile?.farmer_id) {
      try {
        const controller = new AbortController()
        const timeoutId = setTimeout(() => controller.abort(), 5000)

        const { data } = await supabase
          .from('orders')
          .select(`
            *,
            buyers(full_name, buyer_type, address),
            produce_listings(crop_type, price)
          `)
          .order('created_at', { ascending: false })

        clearTimeout(timeoutId)

        if (data?.length) {
          const remoteIds = new Set(data.map((d) => String(d.id)))
          list = [
            ...data,
            ...list.filter((l) => !remoteIds.has(String(l.id)))
          ]
          localStorage.setItem('agrimart_active_orders', JSON.stringify(list))
        }
      } catch (err) {
        console.warn('Failed to fetch remote orders (using local only):', err.message)
      }
    }

    if (list.length === 0) {
      list = [
        {
          id: 'ord-demo-101',
          crop_type: 'Tomato (Grade A)',
          quantity: 250,
          total_cost: 7000,
          status: 'Accepted',
          buyer_name: 'Metro Cash & Carry',
          district: 'Bangalore Urban',
          created_at: new Date().toISOString(),
        },
        {
          id: 'ord-demo-102',
          crop_type: 'Rice (Sona Masoori)',
          quantity: 500,
          total_cost: 22000,
          status: 'Dispatched',
          buyer_name: 'Hotel Nandhini Group',
          district: 'Mysore',
          created_at: new Date(Date.now() - 86400000).toISOString(),
        },
      ]
    }

    if (activeTab !== 'All') {
      list = list.filter((o) => o.status === activeTab)
    }

    setOrders(list)
    setLoading(false)
  }

  const handleStatusUpdate = async (orderId, newStatus) => {
    const updated = orders.map((o) => (o.id === orderId ? { ...o, status: newStatus } : o))
    setOrders(updated)

    try {
      const stored = JSON.parse(localStorage.getItem('agrimart_active_orders') || '[]')
      const saved = stored.map((s) => (s.id === orderId ? { ...s, status: newStatus } : s))
      localStorage.setItem('agrimart_active_orders', JSON.stringify(saved))
    } catch (e) {}

    if (profile?.farmer_id) {
      try {
        await supabase.from('orders').update({ status: newStatus }).eq('id', orderId)
      } catch (dbErr) {}
    }

    showSuccess(`Order status updated to ${newStatus}`)
  }

  const getNextAction = (status) => {
    switch (status) {
      case 'Pending': return { label: 'Accept Order', next: 'Accepted' }
      case 'Accepted': return { label: 'Dispatch Order', next: 'Dispatched' }
      case 'Dispatched': return { label: 'Mark Delivered', next: 'Completed' }
      default: return null
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="animate-spin w-7 h-7 text-canopy" strokeWidth={1.75} />
      </div>
    )
  }

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-3xl font-display font-semibold text-loam">Order Dispatch &amp; Fulfillment</h1>
        <p className="text-muted text-sm mt-1">Track buyer orders, advance dispatch stages, and manage escrow payouts.</p>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-hairline">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors border ${
              activeTab === tab.key
                ? 'bg-canopy text-white border-canopy'
                : 'bg-surface text-muted border-hairline hover:bg-oat hover:text-loam'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {orders.length === 0 ? (
          <div className="plane-1 p-12 text-center space-y-3">
            <Package className="w-12 h-12 text-muted/50 mx-auto" strokeWidth={1.75} />
            <p className="text-muted font-medium text-sm">No orders found under "{activeTab}".</p>
          </div>
        ) : (
          orders.map((order) => {
            const action = getNextAction(order.status)
            const cropName = order.produce_listings?.crop_type || order.crop_type || 'Tomato (Grade A)'
            const buyerName = order.buyers?.full_name || order.buyer_name || 'Verified Buyer'

            return (
              <div
                key={order.id}
                className="plane-1 plane-interactive p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <span className="num-tabular text-xs font-semibold text-muted">
                      ID {order.id.slice(0, 10)}
                    </span>
                    <StatusBadge status={order.status} size="sm" />
                  </div>

                  <h3 className="font-semibold text-loam text-lg">{cropName}</h3>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
                    <span>
                      Quantity: <strong className="text-loam num-tabular">{order.quantity ?? order.qty ?? 0} kg</strong>
                    </span>
                    <span>
                      Escrow Total: <strong className="text-canopy num-tabular">₹{Number(order.total_cost ?? order.total_amt ?? 0).toLocaleString('en-IN')}</strong>
                    </span>
                    <span>
                      Buyer: <strong className="text-loam">{buyerName}</strong>
                    </span>
                  </div>
                </div>

                {action && (
                  <button
                    onClick={() => handleStatusUpdate(order.id, action.next)}
                    className="btn-canopy px-5 py-2.5 text-xs gap-2 w-full md:w-auto"
                  >
                    <Truck className="w-4 h-4" strokeWidth={1.75} />
                    {action.label}
                    <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                )}
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}
