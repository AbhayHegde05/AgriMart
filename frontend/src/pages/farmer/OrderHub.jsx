// OrderHub - Farmer Order Dispatch & Fulfillment Hub
import { useState, useEffect } from 'react'
import { normalizeOrder } from '../../lib/orderData'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { Loader2, Package, Truck, ArrowRight } from 'lucide-react'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui/Badge'
import { translateCrop, formatLocalizedNumber } from '../../lib/i18nData'
import { subscribeTable } from '../../lib/realtime'

const TABS = [
  { key: 'All', labelKey: 'orders.tabs.all' },
  { key: 'Pending', labelKey: 'orders.tabs.pending' },
  { key: 'Accepted', labelKey: 'orders.tabs.accepted' },
  { key: 'Dispatched', labelKey: 'orders.tabs.dispatched' },
  { key: 'Completed', labelKey: 'orders.tabs.completed' },
]

export default function OrderHub() {
  const { t, i18n } = useTranslation('farmer')
  const { t: tc } = useTranslation('common')
  const { t: td } = useTranslation('data')
  const { profile } = useAuth()
  const { success: showSuccess } = useToast()
  const [activeTab, setActiveTab] = useState('All')
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchOrders()
  }, [profile, activeTab])

  // Refresh the hub whenever Supabase reports an orders-table change.
  useEffect(() => subscribeTable(supabase, { table: 'orders' }, () => { fetchOrders() }), [profile?.farmer_id])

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

    setOrders(list.map(normalizeOrder))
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

    showSuccess(t('orders.statusUpdated', { status: tc(`status.${newStatus.toLowerCase()}`) }))
  }

  const getNextAction = (status) => {
    switch (status) {
      case 'Pending': return { label: t('orders.acceptOrder'), next: 'Accepted' }
      case 'Accepted': return { label: t('orders.dispatchOrder'), next: 'Dispatched' }
      case 'Dispatched': return { label: t('orders.markDelivered'), next: 'Completed' }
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

  const activeTabLabel = t(TABS.find((tab) => tab.key === activeTab)?.labelKey || 'orders.tabs.all')

  return (
    <div className="space-y-6 pb-12">
      <div>
        <h1 className="text-3xl font-display font-semibold text-loam">{t('orders.pageTitle')}</h1>
        <p className="text-muted text-sm mt-1">{t('orders.subtitle')}</p>
      </div>

      <div className="flex items-center gap-2 overflow-x-auto pb-2 border-b border-hairline">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors border ${
              activeTab === tab.key
                ? 'bg-canopy text-accent-ink border-canopy'
                : 'bg-surface text-muted border-hairline hover:bg-oat hover:text-loam'
            }`}
          >
            {t(tab.labelKey)}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {orders.length === 0 ? (
          <div className="plane-1 p-12 text-center space-y-3">
            <Package className="w-12 h-12 text-muted/50 mx-auto" strokeWidth={1.75} />
            <p className="text-muted font-medium text-sm">
              {t('orders.noOrdersInTab', { tab: activeTabLabel })}
            </p>
          </div>
        ) : (
          orders.map((order) => {
            const action = getNextAction(order.status)
            const cropName = translateCrop(
              td,
              order.produce_listings?.crop_type || order.crop_type || 'Tomato (Grade A)'
            )
            const buyerName = order.buyers?.full_name || order.buyer_name || tc('defaults.verifiedBuyer')

            return (
              <div
                key={order.id}
                className="plane-1 plane-interactive p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5">
                    <span className="num-tabular text-xs font-semibold text-muted">
                      {t('orders.idLabel', { id: order.id.slice(0, 10) })}
                    </span>
                    <StatusBadge status={order.status} size="sm" />
                  </div>

                  <h3 className="font-semibold text-loam text-lg">{cropName}</h3>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
                    <span>
                      {t('orders.quantityLabel')}{' '}
                      <strong className="text-loam num-tabular">
                        {formatLocalizedNumber(order.quantity ?? order.qty ?? 0, i18n.language)} {tc('units.kg')}
                      </strong>
                    </span>
                    <span>
                      {t('orders.escrowTotalLabel')}{' '}
                      <strong className="text-canopy num-tabular">
                        ₹{formatLocalizedNumber(order.total_cost ?? order.total_amt ?? 0, i18n.language)}
                      </strong>
                    </span>
                    <span>
                      {t('orders.buyerLabel')} <strong className="text-loam">{buyerName}</strong>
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
