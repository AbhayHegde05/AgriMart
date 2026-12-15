// OrderTracking - Real-time order tracking with timeline visualization
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router-dom'
import { 
  Loader2, Package, Truck, CheckCircle, Clock, 
  MapPin, Phone, User, ArrowLeft, Shield, AlertCircle
} from 'lucide-react'
import { useToast } from '../../components/ui/Toast'

export default function OrderTracking() {
  const { t } = useTranslation('common')
  const { orderId } = useParams()
  const navigate = useNavigate()
  const { success: showSuccess, error: showError } = useToast()
  
  const [order, setOrder] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetchOrder()
  }, [orderId])

  const fetchOrder = () => {
    setLoading(true)
    
    // Try to get from localStorage
    try {
      const activeOrders = JSON.parse(localStorage.getItem('agrimart_active_orders') || '[]')
      const foundOrder = activeOrders.find(o => o.id === orderId || o.order_id === orderId)
      
      if (foundOrder) {
        setOrder(foundOrder)
      } else {
        // Use demo order if not found
        setOrder({
          id: orderId || 'ord-demo-101',
          crop_type: 'Tomato (Grade A)',
          quantity: 250,
          total_cost: 7000,
          status: 'Dispatched',
          farmer_name: 'Ramesh Gowda',
          district: 'Bangalore Urban',
          driver: 'Sunil Kumar',
          plate_num: 'KA-04-E-8821',
          created_at: new Date().toISOString(),
          estimated_delivery: new Date(Date.now() + 7200000).toISOString(),
          current_location: 'Hebbal, Bangalore'
        })
      }
    } catch (e) {
      console.error('Failed to fetch order:', e)
    } finally {
      setLoading(false)
    }
  }

  const getTimelineSteps = (status) => {
    const steps = [
      { key: 'pending', label: 'Order Placed', icon: Package, completed: true },
      { key: 'accepted', label: 'Order Accepted', icon: CheckCircle, completed: ['Accepted', 'Dispatched', 'Completed'].includes(status) },
      { key: 'dispatched', label: 'Dispatched', icon: Truck, completed: ['Dispatched', 'Completed'].includes(status) },
      { key: 'delivered', label: 'Delivered', icon: CheckCircle, completed: status === 'Completed' }
    ]
    return steps
  }

  const getStatusColor = (status) => {
    switch (status) {
      case 'Pending': return 'bg-amber-100 text-amber-800'
      case 'Accepted': return 'bg-emerald-100 text-emerald-800'
      case 'Dispatched': return 'bg-purple-100 text-purple-800'
      case 'Completed': return 'bg-blue-100 text-blue-800'
      default: return 'bg-slate-100 text-slate-800'
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="animate-spin w-8 h-8 text-emerald-600" />
      </div>
    )
  }

  if (!order) {
    return (
      <div className="max-w-2xl mx-auto py-12 text-center space-y-4">
        <AlertCircle className="w-16 h-16 text-slate-300 mx-auto" />
        <h2 className="text-xl font-bold text-slate-900">Order not found</h2>
        <button
          onClick={() => navigate('/buyer/orders')}
          className="px-6 py-3 bg-emerald-600 text-white font-bold rounded-xl"
        >
          Back to Orders
        </button>
      </div>
    )
  }

  const timeline = getTimelineSteps(order.status)

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {/* Header */}
      <div className="flex items-center gap-4">
        <button
          onClick={() => navigate('/buyer/orders')}
          className="p-2 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-xl transition-colors"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-2xl font-black text-slate-900">Order Tracking</h1>
          <p className="text-slate-500 text-sm">Order ID: {order.id}</p>
        </div>
      </div>

      {/* Order Summary Card */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 bg-emerald-100 rounded-2xl flex items-center justify-center">
              <Package className="w-8 h-8 text-emerald-600" />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-lg">{order.crop_type}</h3>
              <p className="text-slate-500 text-sm">Quantity: {order.quantity} kg</p>
              <p className="text-emerald-700 font-black font-mono mt-1">₹{order.total_cost?.toLocaleString()}</p>
            </div>
          </div>
          <span className={`px-4 py-2 rounded-full text-xs font-bold ${getStatusColor(order.status)}`}>
            {order.status}
          </span>
        </div>
      </div>

      {/* Timeline */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm">
        <h3 className="font-black text-slate-900 text-base mb-6">Delivery Timeline</h3>
        <div className="space-y-0">
          {timeline.map((step, index) => {
            const Icon = step.icon
            const isLast = index === timeline.length - 1
            return (
              <div key={step.key} className="flex items-start gap-4">
                <div className="flex flex-col items-center">
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center ${
                    step.completed ? 'bg-emerald-600 text-white' : 'bg-slate-100 text-slate-400'
                  }`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  {!isLast && (
                    <div className={`w-0.5 h-12 ${step.completed ? 'bg-emerald-600' : 'bg-slate-200'}`} />
                  )}
                </div>
                <div className="flex-1 pb-8">
                  <p className={`font-bold ${step.completed ? 'text-slate-900' : 'text-slate-400'}`}>
                    {step.label}
                  </p>
                  {step.completed && (
                    <p className="text-xs text-slate-500 mt-1">
                      {index === 0 ? new Date(order.created_at).toLocaleString() : 
                       index === timeline.length - 1 && order.status === 'Completed' ? 'Delivered' :
                       'In Progress'}
                    </p>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Delivery Details */}
      {order.status === 'Dispatched' && (
        <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm">
          <h3 className="font-black text-slate-900 text-base mb-4 flex items-center gap-2">
            <Truck className="w-5 h-5 text-purple-600" />
            Delivery Details
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 bg-slate-50 rounded-xl">
              <p className="text-xs text-slate-500 mb-1">Driver Name</p>
              <p className="font-bold text-slate-900">{order.driver || 'Sunil Kumar'}</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl">
              <p className="text-xs text-slate-500 mb-1">Vehicle Number</p>
              <p className="font-mono font-bold text-slate-900">{order.plate_num || 'KA-04-E-8821'}</p>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl">
              <p className="text-xs text-slate-500 mb-1">Current Location</p>
              <p className="font-bold text-slate-900 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-emerald-600" />
                {order.current_location || 'En route'}
              </p>
            </div>
            <div className="p-4 bg-slate-50 rounded-xl">
              <p className="text-xs text-slate-500 mb-1">Estimated Delivery</p>
              <p className="font-bold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600" />
                {order.estimated_delivery ? new Date(order.estimated_delivery).toLocaleString() : '2 hours'}
              </p>
            </div>
          </div>
          <button className="w-full mt-4 py-3 bg-purple-600 hover:bg-purple-500 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2">
            <Phone className="w-4 h-4" />
            Contact Driver
          </button>
        </div>
      )}

      {/* Farmer Info */}
      <div className="bg-white border border-slate-200 rounded-3xl p-6 shadow-sm">
        <h3 className="font-black text-slate-900 text-base mb-4 flex items-center gap-2">
          <User className="w-5 h-5 text-emerald-600" />
          Farmer Information
        </h3>
        <div className="flex items-center justify-between">
          <div>
            <p className="font-bold text-slate-900">{order.farmer_name || 'Ramesh Gowda'}</p>
            <p className="text-slate-500 text-sm">{order.district || 'Bangalore Urban'}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="px-3 py-1 bg-emerald-100 text-emerald-800 rounded-full text-xs font-bold flex items-center gap-1">
              <Shield className="w-3 h-3" />
              Verified
            </span>
          </div>
        </div>
      </div>

      {/* Escrow Info */}
      <div className="bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-3xl p-6">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 bg-emerald-100 rounded-xl flex items-center justify-center shrink-0">
            <Shield className="w-6 h-6 text-emerald-600" />
          </div>
          <div>
            <h4 className="font-bold text-emerald-900">Escrow Protection Active</h4>
            <p className="text-sm text-emerald-700 mt-1">
              Your payment of ₹{order.total_cost?.toLocaleString()} is securely held in escrow and will only be released to the farmer after you confirm delivery.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}
