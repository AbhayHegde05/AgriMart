// Notifications - Editorial notification drawer
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Bell, X, AlertTriangle, Package, Truck, IndianRupee, Shield } from 'lucide-react'
import { formatLocalizedNumber, formatLocalizedDate } from '../../lib/i18nData'
import { useAuth } from '../../hooks/useAuth'
import { fetchNotifications, markNotificationRead } from '../../lib/marketApi'
import { subscribeToNotifications } from '../../lib/realtime'
import { supabase } from '../../lib/supabaseClient'

const DEMO_KEYS = { 'notif-1': 'order', 'notif-2': 'escrow', 'notif-3': 'alert' }

export default function Notifications() {
  const { t, i18n } = useTranslation('common')
  const { user } = useAuth()
  const [notifications, setNotifications] = useState([])
  const [isOpen, setIsOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)

  // Signed-in users see real backend notifications (live via realtime);
  // local demo sessions keep the localStorage demo drawer below.
  useEffect(() => {
    if (!user?.id) return undefined
    let active = true
    const loadRemote = async () => {
      const rows = await fetchNotifications()
      if (!active || !Array.isArray(rows) || rows.length === 0) return
      const mapped = rows.map((row) => ({
        id: row.id,
        type: row.type || 'order',
        title: row.title,
        message: row.body || row.message || '',
        time: row.created_at,
        read: Boolean(row.read),
      }))
      setNotifications(mapped)
      setUnreadCount(mapped.filter((n) => !n.read).length)
    }
    loadRemote()
    const unsubscribe = subscribeToNotifications(supabase, user.id, loadRemote)
    return () => { active = false; unsubscribe() }
  }, [user?.id])

  useEffect(() => {
    if (user?.id) return undefined
    const loadNotifications = () => {
      try {
        const stored = JSON.parse(localStorage.getItem('agrimart_notifications') || '[]')
        const hydrated = stored.map((n) => (
          DEMO_KEYS[n.id] && !n.demoKey ? { ...n, demoKey: DEMO_KEYS[n.id] } : n
        ))
        setNotifications(hydrated)
        setUnreadCount(hydrated.filter((n) => !n.read).length)
      } catch (e) {
        console.warn('Failed to load notifications:', e)
      }
    }

    loadNotifications()

    if (!localStorage.getItem('agrimart_notifications')) {
      const demoNotifications = [
        {
          id: 'notif-1',
          demoKey: 'order',
          type: 'order',
          title: 'New Order Received',
          message: 'Metro Cash & Carry placed an order for 250 kg Tomato (Grade A)',
          time: new Date().toISOString(),
          read: false,
        },
        {
          id: 'notif-2',
          demoKey: 'escrow',
          type: 'escrow',
          title: 'Escrow Payment Released',
          message: '₹22,000 released to your wallet for order #ord-102',
          time: new Date(Date.now() - 3600000).toISOString(),
          read: false,
        },
        {
          id: 'notif-3',
          demoKey: 'alert',
          type: 'alert',
          title: 'Price Alert: Tomato',
          message: 'APMC benchmark price for Tomato increased to ₹30/kg',
          time: new Date(Date.now() - 7200000).toISOString(),
          read: true,
        },
      ]
      localStorage.setItem('agrimart_notifications', JSON.stringify(demoNotifications))
      setNotifications(demoNotifications)
      setUnreadCount(2)
    }

    const interval = setInterval(loadNotifications, 30000)
    return () => clearInterval(interval)
  }, [user?.id])

  const markAsRead = (id) => {
    const updated = notifications.map((n) => (n.id === id ? { ...n, read: true } : n))
    setNotifications(updated)
    setUnreadCount(updated.filter((n) => !n.read).length)
    if (user?.id) markNotificationRead(id)
    else localStorage.setItem('agrimart_notifications', JSON.stringify(updated))
  }

  const markAllAsRead = () => {
    const unreadIds = notifications.filter((n) => !n.read).map((n) => n.id)
    const updated = notifications.map((n) => ({ ...n, read: true }))
    setNotifications(updated)
    setUnreadCount(0)
    if (user?.id) unreadIds.forEach((id) => markNotificationRead(id))
    else localStorage.setItem('agrimart_notifications', JSON.stringify(updated))
  }

  const clearNotification = (id) => {
    const updated = notifications.filter((n) => n.id !== id)
    setNotifications(updated)
    setUnreadCount(updated.filter((n) => !n.read).length)
    localStorage.setItem('agrimart_notifications', JSON.stringify(updated))
  }

  const getIcon = (type) => {
    switch (type) {
      case 'order': return Package
      case 'escrow': return IndianRupee
      case 'dispatch': return Truck
      case 'alert': return AlertTriangle
      case 'security': return Shield
      default: return Bell
    }
  }

  const getColor = (type) => {
    switch (type) {
      case 'order': return 'bg-canopy-tint text-canopy'
      case 'escrow': return 'bg-terracotta-tint text-terracotta'
      case 'dispatch': return 'bg-oat text-loam'
      case 'alert': return 'bg-terracotta-tint text-status-escrow'
      case 'security': return 'bg-status-dispute-tint text-status-dispute'
      default: return 'bg-oat text-muted'
    }
  }

  const formatTime = (isoString) => {
    const date = new Date(isoString)
    const now = new Date()
    const diffMs = now - date
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)
    if (diffMins < 1) return t('notifications.justNow')
    if (diffMins < 60) return t('notifications.minutesAgo', { count: diffMins })
    if (diffHours < 24) return t('notifications.hoursAgo', { count: diffHours })
    if (diffDays < 7) return t('notifications.daysAgo', { count: diffDays })
    return formatLocalizedDate(isoString, i18n.language)
  }

  return (
    <div className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="relative p-2 text-muted hover:text-loam hover:bg-oat rounded-xl transition-colors"
        aria-label={t('notifications.ariaLabel')}
      >
        <Bell className="w-5 h-5" strokeWidth={1.75} />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-terracotta text-accent-ink text-[10px] font-bold rounded-full flex items-center justify-center num-tabular">
            {unreadCount > 9 ? `${formatLocalizedNumber(9, i18n.language)}+` : formatLocalizedNumber(unreadCount, i18n.language)}
          </span>
        )}
      </button>

      {isOpen && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setIsOpen(false)} />
          <div className="absolute right-0 top-11 w-96 max-w-[calc(100vw-2rem)] bg-surface border border-hairline rounded-2xl shadow-plane-2 z-50 max-h-[480px] flex flex-col">
            <div className="p-4 border-b border-hairline flex items-center justify-between">
              <h3 className="font-semibold text-loam text-sm">{t('notifications.title')}</h3>
              {unreadCount > 0 && (
                <button onClick={markAllAsRead} className="text-xs font-semibold text-canopy hover:underline">
                  {t('notifications.markAllRead')}
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-hairline">
              {notifications.length === 0 ? (
                <div className="p-8 text-center">
                  <Bell className="w-10 h-10 text-muted/40 mx-auto mb-2" strokeWidth={1.75} />
                  <p className="text-sm text-muted">{t('notifications.empty')}</p>
                </div>
              ) : (
                notifications.map((notif) => {
                  const Icon = getIcon(notif.type)
                  const title = notif.demoKey ? t(`notifications.demo.${notif.demoKey}Title`) : notif.title
                  const message = notif.demoKey ? t(`notifications.demo.${notif.demoKey}Message`) : notif.message
                  return (
                    <div
                      key={notif.id}
                      className={`p-4 hover:bg-oat/50 transition-colors ${!notif.read ? 'bg-canopy-tint/35' : ''}`}
                    >
                      <div className="flex items-start gap-3">
                        <div className={`p-2 rounded-xl ${getColor(notif.type)} shrink-0`}>
                          <Icon className="w-4 h-4" strokeWidth={1.75} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-loam text-sm">{title}</p>
                            <button
                              onClick={() => clearNotification(notif.id)}
                              className="text-muted hover:text-loam shrink-0"
                              aria-label={t('notifications.clearOne')}
                            >
                              <X className="w-4 h-4" strokeWidth={1.75} />
                            </button>
                          </div>
                          <p className="text-xs text-muted mt-1 line-clamp-2">{message}</p>
                          <div className="flex items-center justify-between mt-2">
                            <span className="text-[11px] text-muted num-tabular">{formatTime(notif.time)}</span>
                            {!notif.read && (
                              <button
                                onClick={() => markAsRead(notif.id)}
                                className="text-[11px] font-semibold text-canopy hover:underline"
                              >
                                {t('notifications.markAsRead')}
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

            <div className="p-3 border-t border-hairline text-center">
              <button
                onClick={() => {
                  setNotifications([])
                  setUnreadCount(0)
                  localStorage.setItem('agrimart_notifications', '[]')
                }}
                className="text-xs font-semibold text-muted hover:text-loam"
              >
                {t('notifications.clearAll')}
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
