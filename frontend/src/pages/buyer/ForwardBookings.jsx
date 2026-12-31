// Buyer Portal — Forward Bookings (advance harvest contracts)
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui'
import {
  fetchMyBookings, createForwardBooking, updateForwardBooking,
} from '../../lib/marketApi'
import { normalizeBookings, bookingActionsFor } from '../../lib/bookingStatus'
import { translateCrop, formatLocalizedNumber } from '../../lib/i18nData'
import { CalendarClock, Plus, XCircle, Loader2 } from 'lucide-react'

const UNITS = [
  { value: 'kg', label: 'kg' },
  { value: 'quintal', label: 'quintal' },
  { value: 'tonne', label: 'tonne' },
]

const EMPTY_FORM = {
  crop_type: '',
  quantity: '',
  unit: 'kg',
  price_per_unit: '',
  delivery_window_start: '',
  delivery_window_end: '',
  notes: '',
}

function ForwardBookings() {
  const { t, i18n } = useTranslation(['buyer', 'common'])
  const { t: td } = useTranslation('data')
  const { user } = useAuth()
  const toast = useToast()

  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [form, setForm] = useState(EMPTY_FORM)
  const [submitting, setSubmitting] = useState(false)
  const [actingId, setActingId] = useState(null)

  useEffect(() => {
    let active = true
    fetchMyBookings().then((rows) => {
      if (active) setBookings(normalizeBookings(rows))
    }).finally(() => {
      if (active) setLoading(false)
    })
    return () => { active = false }
  }, [user?.id])

  const setField = (field, value) => setForm((prev) => ({ ...prev, [field]: value }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!form.crop_type || !form.quantity || !form.price_per_unit) {
      toast.warning(t('bookings.formIncomplete'))
      return
    }
    setSubmitting(true)
    try {
      const created = await createForwardBooking({
        crop_type: form.crop_type,
        quantity: Number(form.quantity),
        unit: form.unit,
        price_per_unit: Number(form.price_per_unit),
        delivery_window_start: form.delivery_window_start || null,
        delivery_window_end: form.delivery_window_end || null,
        notes: form.notes || undefined,
      })
      if (!created) throw new Error('degraded')
      setForm(EMPTY_FORM)
      setBookings(normalizeBookings(await fetchMyBookings()))
      toast.success(t('bookings.createdToast'))
    } catch {
      toast.error(t('bookings.failedToast'))
    } finally {
      setSubmitting(false)
    }
  }

  const handleAction = async (booking, action) => {
    setActingId(booking.id)
    try {
      const result = await updateForwardBooking(booking.id, action)
      if (!result) throw new Error('degraded')
      setBookings(normalizeBookings(await fetchMyBookings()))
      toast.success(t('bookings.cancelledToast'))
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

      <form onSubmit={handleSubmit} className="plane-1 p-6 space-y-5">
        <div className="flex items-center gap-2">
          <CalendarClock className="w-5 h-5 text-canopy" strokeWidth={1.75} />
          <h2 className="font-display text-lg font-semibold text-loam">{t('bookings.createTitle')}</h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('bookings.crop')}
            </label>
            <input
              type="text"
              required
              value={form.crop_type}
              onChange={(e) => setField('crop_type', e.target.value)}
              placeholder={t('bookings.cropPlaceholder')}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                {t('bookings.quantity')}
              </label>
              <input
                type="number"
                min="1"
                step="1"
                required
                value={form.quantity}
                onChange={(e) => setField('quantity', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam num-tabular focus:outline-none focus:border-canopy"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
                {t('bookings.unit')}
              </label>
              <select
                value={form.unit}
                onChange={(e) => setField('unit', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
              >
                {UNITS.map((unit) => (
                  <option key={unit.value} value={unit.value}>{unit.label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('bookings.pricePerUnit')}
            </label>
            <input
              type="number"
              min="0.5"
              step="0.5"
              required
              value={form.price_per_unit}
              onChange={(e) => setField('price_per_unit', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam num-tabular focus:outline-none focus:border-canopy"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('bookings.windowStart')}
            </label>
            <input
              type="date"
              required
              value={form.delivery_window_start}
              onChange={(e) => setField('delivery_window_start', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
              {t('bookings.windowEnd')}
            </label>
            <input
              type="date"
              required
              value={form.delivery_window_end}
              onChange={(e) => setField('delivery_window_end', e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-muted mb-1.5">
            {t('bookings.notes')}
          </label>
          <textarea
            rows={2}
            value={form.notes}
            onChange={(e) => setField('notes', e.target.value)}
            placeholder={t('bookings.notesPlaceholder')}
            className="w-full px-3.5 py-2.5 rounded-lg bg-canvas border border-hairline text-sm text-loam focus:outline-none focus:border-canopy"
          />
        </div>

        <div className="pt-3 border-t border-hairline flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="btn-canopy text-sm inline-flex items-center gap-2 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} />
                <span>{t('bookings.submitting')}</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                <span>{t('bookings.submit')}</span>
              </>
            )}
          </button>
        </div>
      </form>

      <div className="space-y-4">
        <h2 className="font-display text-xl font-semibold text-loam">{t('bookings.mineTitle')}</h2>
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
            const actions = bookingActionsFor(booking.status, 'buyer')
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
                <div className="flex items-center gap-2">
                  {actions.includes('cancel') && (
                    <button
                      type="button"
                      onClick={() => handleAction(booking, 'cancel')}
                      disabled={actingId === booking.id}
                      className="px-3 py-1.5 rounded-lg border border-hairline bg-surface hover:bg-status-dispute/10 hover:text-status-dispute text-xs font-medium text-muted inline-flex items-center gap-1.5 disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                      {t('bookings.cancel')}
                    </button>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>
    </div>
  )
}

export default ForwardBookings
