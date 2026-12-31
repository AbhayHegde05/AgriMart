// Farmer Portal — Incoming Forward Bookings (accept / reject / fulfill)
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui'
import { fetchMyBookings, updateForwardBooking } from '../../lib/marketApi'
import { normalizeBookings, bookingActionsFor } from '../../lib/bookingStatus'
import { translateCrop, formatLocalizedNumber } from '../../lib/i18nData'
import { CalendarClock, CheckCircle2, XCircle, Truck } from 'lucide-react'

const ACTION_META = {
  accept: { labelKey: 'bookings.accept', Icon: CheckCircle2, className: 'btn-canopy' },
  reject: { labelKey: 'bookings.reject', Icon: XCircle, className: 'px-3 py-1.5 rounded-lg border border-hairline bg-surface hover:bg-status-dispute/10 hover:text-status-dispute text-xs font-medium text-muted inline-flex items-center gap-1.5' },
  fulfill: { labelKey: 'bookings.fulfill', Icon: Truck, className: 'px-3 py-1.5 rounded-lg border border-canopy/25 bg-canopy-tint text-canopy text-xs font-semibold inline-flex items-center gap-1.5' },
}

function IncomingBookings() {
  const { t, i18n } = useTranslation(['farmer', 'common'])
  const { t: td } = useTranslation('data')
  const { profile } = useAuth()
  const toast = useToast()

  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [actingId, setActingId] = useState(null)

  useEffect(() => {
    let active = true
    fetchMyBookings().then((rows) => {
      if (active) setBookings(normalizeBookings(rows))
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [profile?.farmer_id])

  const handleAction = async (booking, action) => {
    setActingId(booking.id)
    try {
      const result = await updateForwardBooking(booking.id, action)
      if (!result) throw new Error('degraded')
      setBookings(normalizeBookings(await fetchMyBookings()))
      toast.success(t('bookings.updatedToast'))
    } catch {
      toast.error(t('bookings.failedToast'))
    } finally {
      setActingId(null)
    }
  }

  return (
    <div className="space-y-6 pb-16">
      <div className="border-b border-hairline pb-5">
        <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('bookings.eyebrow')}</p>
        <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('bookings.title')}</h1>
        <p className="text-sm text-muted mt-1">{t('bookings.subtitle')}</p>
      </div>

      <div className="space-y-4">
        {loading ? (
          <div className="plane-1 p-10 text-center text-sm text-muted">{t('bookings.loading')}</div>
        ) : bookings.length === 0 ? (
          <div className="plane-1 p-10 text-center space-y-2">
            <CalendarClock className="w-9 h-9 text-muted/60 mx-auto" strokeWidth={1.5} />
            <h3 className="font-display text-lg font-semibold text-loam">{t('bookings.emptyTitle')}</h3>
            <p className="text-sm text-muted">{t('bookings.emptyDesc')}</p>
          </div>
        ) : (
          bookings.map((booking) => {
            const actions = bookingActionsFor(booking.status, 'farmer')
            return (
              <div key={booking.id} className="plane-1 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <StatusBadge status={booking.status} />
                    <span className="text-xs text-muted num-tabular">
                      {t('bookings.windowLabel', {
                        start: booking.delivery_window_start || '—',
                        end: booking.delivery_window_end || '—',
                      })}
                    </span>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-loam">
                    {translateCrop(td, booking.crop_type) || t('common:defaults.produce')}
                  </h3>
                  <p className="text-xs text-muted num-tabular">
                    {formatLocalizedNumber(booking.quantity, i18n.language)} {booking.unit} × ₹
                    {formatLocalizedNumber(booking.price_per_unit, i18n.language)} / {booking.unit}
                  </p>
                  {booking.notes && <p className="text-xs text-muted">{booking.notes}</p>}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  {actions.map((action) => {
                    const meta = ACTION_META[action]
                    const Icon = meta.Icon
                    return (
                      <button
                        key={action}
                        type="button"
                        onClick={() => handleAction(booking, action)}
                        disabled={actingId === booking.id}
                        className={`${meta.className} disabled:opacity-50`}
                      >
                        <Icon className="w-3.5 h-3.5" strokeWidth={1.75} />
                        {t(meta.labelKey)}
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export default IncomingBookings
