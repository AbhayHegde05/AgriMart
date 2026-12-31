// Shared role-agnostic notifications page (poll once on mount, mark read).
// Mounted under /farmer/notifications, /buyer/notifications and
// /admin/notifications; degrades to the empty state when /notifications fails.
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import {
  fetchNotificationPreferences,
  fetchNotifications,
  markNotificationRead,
  saveNotificationPreferences,
  savePushSubscription,
} from '../../lib/marketApi'
import { isPushSupported, subscribeToPush } from '../../lib/pushNotifications'
import { subscribeToNotifications } from '../../lib/realtime'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { Bell, CheckCircle2 } from 'lucide-react'
import { formatLocalizedDate, formatLocalizedNumber } from '../../lib/i18nData'

function NotificationsPage() {
  const { t, i18n } = useTranslation('common')
  const { user } = useAuth()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [prefs, setPrefs] = useState({ push_enabled: true, sms_enabled: false, email_enabled: true, phone: '' })
  const [pushMessage, setPushMessage] = useState('')
  const [savingPrefs, setSavingPrefs] = useState(false)

  const loadItems = () => fetchNotifications().then((rows) => {
    setItems(Array.isArray(rows) ? rows.filter((row) => row && row.id != null) : [])
  }).finally(() => setLoading(false))

  useEffect(() => {
    let active = true
    fetchNotifications().then((rows) => {
      if (!active) return
      setItems(Array.isArray(rows) ? rows.filter((row) => row && row.id != null) : [])
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [])

  // New notifications arrive live over Supabase Realtime.
  useEffect(() => subscribeToNotifications(supabase, user?.id, () => { loadItems() }), [user?.id])

  useEffect(() => {
    let active = true
    fetchNotificationPreferences().then((row) => {
      if (!active || !row) return
      setPrefs({
        push_enabled: row.push_enabled !== false,
        sms_enabled: Boolean(row.sms_enabled),
        email_enabled: row.email_enabled !== false,
        phone: row.phone || '',
      })
    })
    return () => { active = false }
  }, [user?.id])

  const handleEnablePush = async () => {
    setPushMessage('')
    const vapidPublicKey = import.meta.env.VITE_VAPID_PUBLIC_KEY
    if (!isPushSupported() || !vapidPublicKey) {
      setPushMessage(t('notificationsPage.pushUnsupported'))
      return
    }
    try {
      const payload = await subscribeToPush({ vapidPublicKey, saveSubscription: savePushSubscription })
      if (!payload) {
        setPushMessage(t('notificationsPage.pushUnsupported'))
        return
      }
      setPushMessage(t('notificationsPage.pushEnabled'))
      setPrefs((prev) => ({ ...prev, push_enabled: true }))
      await saveNotificationPreferences({ push_enabled: true })
    } catch {
      setPushMessage(t('notificationsPage.pushFailed'))
    }
  }

  const handleSavePrefs = async () => {
    setSavingPrefs(true)
    try {
      const saved = await saveNotificationPreferences({
        push_enabled: prefs.push_enabled,
        sms_enabled: prefs.sms_enabled,
        email_enabled: prefs.email_enabled,
        phone: prefs.phone || null,
      })
      if (saved) {
        setPrefs({
          push_enabled: saved.push_enabled !== false,
          sms_enabled: Boolean(saved.sms_enabled),
          email_enabled: saved.email_enabled !== false,
          phone: saved.phone || '',
        })
      }
    } finally {
      setSavingPrefs(false)
    }
  }

  const handleMarkRead = async (item) => {
    setItems((prev) => prev.map((row) => (row.id === item.id ? { ...row, read: true } : row)))
    await markNotificationRead(item.id)
  }

  const handleMarkAllRead = async () => {
    const unread = items.filter((row) => !row.read)
    setItems((prev) => prev.map((row) => ({ ...row, read: true })))
    await Promise.all(unread.map((row) => markNotificationRead(row.id)))
  }

  const unreadCount = items.filter((row) => !row.read).length

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16">
      <div className="border-b border-hairline pb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">
            {t('notificationsPage.eyebrow')}
          </p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">
            {t('notificationsPage.title')}
          </h1>
          <p className="text-sm text-muted mt-1">{t('notificationsPage.subtitle')}</p>
        </div>
        <div className="flex items-center gap-2.5">
          {unreadCount > 0 && (
            <span className="px-3 py-1.5 rounded-lg bg-terracotta-tint border border-terracotta/25 text-xs font-semibold text-status-escrow num-tabular">
              {t('notificationsPage.unreadCount', { count: formatLocalizedNumber(unreadCount, i18n.language) })}
            </span>
          )}
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="btn-canopy text-xs px-3 py-1.5"
            >
              {t('notificationsPage.markAllRead')}
            </button>
          )}
        </div>
      </div>

      <div className="plane-1 p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-display text-base font-semibold text-loam">{t('notificationsPage.pushTitle')}</h2>
            <p className="text-xs text-muted">{t('notificationsPage.pushDesc')}</p>
            {pushMessage && <p role="status" className="text-xs font-medium text-canopy">{pushMessage}</p>}
          </div>
          <button type="button" onClick={handleEnablePush} className="btn-canopy text-xs px-3 py-1.5">
            {t('notificationsPage.pushEnable')}
          </button>
        </div>
        <div className="border-t border-hairline pt-4 space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">{t('notificationsPage.preferencesTitle')}</h3>
          <div className="flex flex-wrap gap-4 text-sm text-loam">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={prefs.push_enabled} onChange={(e) => setPrefs({ ...prefs, push_enabled: e.target.checked })} />
              {t('notificationsPage.pushToggle')}
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={prefs.sms_enabled} onChange={(e) => setPrefs({ ...prefs, sms_enabled: e.target.checked })} />
              {t('notificationsPage.smsToggle')}
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={prefs.email_enabled} onChange={(e) => setPrefs({ ...prefs, email_enabled: e.target.checked })} />
              {t('notificationsPage.emailToggle')}
            </label>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-sm text-loam space-y-1">
              <span className="block text-xs font-semibold uppercase tracking-wider text-muted">{t('notificationsPage.phoneLabel')}</span>
              <input type="tel" value={prefs.phone || ''} onChange={(e) => setPrefs({ ...prefs, phone: e.target.value })} className="px-3 py-2 bg-surface border border-hairline rounded-xl text-sm num-tabular focus:outline-none focus:ring-2 focus:ring-canopy" />
            </label>
            <button type="button" onClick={handleSavePrefs} disabled={savingPrefs} className="btn-canopy text-xs px-3 py-2 disabled:opacity-60">
              {t('notificationsPage.savePreferences')}
            </button>
            {prefs.sms_enabled && <span className="text-xs font-medium text-canopy">{t('notificationsPage.preferencesSaved')}</span>}
          </div>
        </div>
      </div>

      {loading ? (
        <div className="plane-1 p-10 text-center text-sm text-muted">{t('notificationsPage.loading')}</div>
      ) : items.length === 0 ? (
        <div className="plane-1 p-12 text-center space-y-3">
          <Bell className="w-10 h-10 text-muted mx-auto" strokeWidth={1.5} />
          <h3 className="font-display text-xl font-semibold text-loam">{t('notificationsPage.emptyTitle')}</h3>
          <p className="text-sm text-muted">{t('notificationsPage.emptyDesc')}</p>
        </div>
      ) : (
        <div className="plane-1 divide-y divide-hairline">
          {items.map((item) => (
            <div key={item.id} className={`p-5 space-y-2 ${!item.read ? 'bg-canopy-tint/35' : ''}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="font-semibold text-loam text-sm">{item.title || t('notificationsPage.itemTitle')}</p>
                  <p className="text-sm text-muted">{item.body || item.message || ''}</p>
                  <p className="text-[11px] text-muted num-tabular">
                    {item.created_at ? formatLocalizedDate(item.created_at, i18n.language) : ''}
                  </p>
                </div>
                {!item.read ? (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(item)}
                    className="shrink-0 text-xs font-semibold text-canopy hover:underline inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    {t('notificationsPage.markRead')}
                  </button>
                ) : (
                  <span className="shrink-0 text-[11px] font-semibold text-muted">
                    {t('notificationsPage.readLabel')}
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default NotificationsPage
