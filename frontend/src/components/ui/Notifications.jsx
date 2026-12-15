// Notifications - Real-time notification system for AgriMart
import { useState, useEffect } from 'react'
import { Bell, X, CheckCircle, AlertTriangle, Package, Truck, DollarSign, Shield } from 'lucide-react'

export default function Notifications() {
  const [notifications, setNotifications] = useState([])
  const [isOpen, setIsOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    // Load notifications from localStorage
    const loadNotifications = () => {
      try {
        const stored = JSON.parse(localStorage.getItem('agrimart_notifications') || '[]')
        setNotifications(stored)
        setUnreadCount(stored.filter(n => !n.read).length)
      } catch (e) {
        console.warn('Failed to load notifications:', e)
      }
    }

    loadNotifications()

    // Add some demo notifications if empty
    if (!localStorage.getItem('agrimart_notifications')) {
      const demoNotifications = [
        {
          id: 'notif-1',
          type: 'order',
          title: 'New Order Received',
          message: 'Metro Cash & Carry placed an order for 250 kg Tomato (Grade A)',
          time: new Date().toISOString(),
          read: false
        },
        {
          id: 'notif-2',
          type: 'escrow',
          title: 'Escrow Payment Released',
          message: '₹22,000 released to your wallet for order #ord-102',
          time: new Date(Date.now() - 3600000).toISOString(),
          read: false
        },
        {
          id: 'notif-3',
          type: 'alert',
          title: 'Price Alert: Tomato',
          message: 'APMC benchmark price for Tomato increased to ₹30/kg',
          time: new Date(Date.now() - 7200000).toISOString(),
          read: true
        }
      ]
      localStorage.setItem('agrimart_notifications', JSON.stringify(demoNotifications))
      setNotifications(demoNotifications)
      setUnreadCount(2)
    }

    // Check for new notifications every 30 seconds
    const interval = setInterval(loadNotifications, 30000)
    return () => clearInterval(interval)
  }, [])

  const markAsRead = (id) => {
    const updated = notifications.map(n => 
      n.id === id ? { ...n, read: true } : n
    )
    setNotifications(updated)
    setUnreadCount(updated.filter(n => !n.read).length)
    localStorage.setItem('agrimart_notifications', JSON.stringify(updated))
  }

  const markAllAsRead = () => {
    const updated = notifications.map(n => ({ ...n, read: true }))
    setNotifications(updated)
    setUnreadCount(0)
    localStorage.setItem('agrimart_notifications', JSON.stringify(updated))
  }

  const clearNotification = (id) => {
    const updated = notifications.filter(n => n.id !== id)
    setNotifications(updated)
    setUnreadCount(updated.filter(n => !n.read).length)
    localStorage.setItem('agrimart_notifications', JSON.stringify(updated))
  }

  const getIcon = (type) => {
    switch (type) {
      case 'order': return Package
      case 'escrow': return DollarSign
      case 'dispatch': return Truck
      case 'alert': return AlertTriangle
      case 'security': return Shield
      default: return Bell
    }
  }

  const getColor = (type) => {
    switch (type) {
      case 'order': return 'bg-emerald-100 text-emerald-700'
      case 'escrow': return 'bg-blue-100 text-blue-700'
      case 'dispatch': return 'bg-purple-100 text-purple-700'
      case 'alert': return 'bg-amber-100 text-amber-700'
      case 'security': return 'bg-rose-100 text-rose-700'
      default: return 'bg-slate-100 text-slate-700'
    }
  }

  const formatTime = (isoString) => {
    const date = new Date(isoString)
    const now = new Date()
    const diffMs = now - date
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays < 7) return `${diffDays}d ago`
    return date.toLocaleDateString()
  }

  return (
    <div className="relative">
      {/* Notification Bell Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-xl transition-colors"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-5 h-5 bg-rose-600 text-white text-xs font-bold rounded-full flex items-center justify-center">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {/* Notifications Dropdown */}
      {isOpen && (
        <>
          {/* Backdrop */}
          <div 
            className="fixed inset-0 z-40" 
            onClick={() => setIsOpen(false)}
          />

          {/* Dropdown Panel */}
          <div className="absolute right-0 top-12 w-96 bg-white border border-slate-200 rounded-2xl shadow-xl z-50 max-h-[500px] flex flex-col">
            {/* Header */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Notifications</h3>
              {unreadCount > 0 && (
                <button
                  onClick={markAllAsRead}
                  className="text-xs font-bold text-emerald-600 hover:text-emerald-700"
                >
                  Mark all read
                </button>
              )}
            </div>

            {/* Notifications List */}
            <div className="flex-1 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="p-8 text-center">
                  <Bell className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                  <p className="text-sm text-slate-500">No notifications yet</p>
                </div>
              ) : (
                notifications.map((notif) => {
                  const Icon = getIcon(notif.type)
                  return (
                    <div
                      key={notif.id}
                      className={`p-4 border-b border-slate-50 hover:bg-slate-50 transition-colors ${
                        !notif.read ? 'bg-emerald-50/50' : ''
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`p-2 rounded-lg ${getColor(notif.type)} shrink-0`}>
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-bold text-slate-900 text-sm">{notif.title}</p>
                            <button
                              onClick={() => clearNotification(notif.id)}
                              className="text-slate-400 hover:text-slate-600 shrink-0"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <p className="text-xs text-slate-600 mt-1 line-clamp-2">{notif.message}</p>
                          <div className="flex items-center justify-between mt-2">
                            <span className="text-[10px] text-slate-400">{formatTime(notif.time)}</span>
                            {!notif.read && (
                              <button
                                onClick={() => markAsRead(notif.id)}
                                className="text-[10px] font-bold text-emerald-600 hover:text-emerald-700"
                              >
                                Mark as read
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            {/* Footer */}
            <div className="p-3 border-t border-slate-100 text-center">
              <button
                onClick={() => {
                  setNotifications([])
                  setUnreadCount(0)
                  localStorage.setItem('agrimart_notifications', '[]')
                }}
                className="text-xs font-bold text-slate-500 hover:text-slate-700"
              >
                Clear all notifications
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
