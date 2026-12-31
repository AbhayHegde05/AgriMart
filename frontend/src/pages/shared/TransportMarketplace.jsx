// Shared transport marketplace: post dispatch jobs, bid with offers, accept
// an offer, and follow the vehicle live. Mounted for farmers (post/accept)
// and buyers (post for own orders / bid with own fleet). Degrades to empty
// states when the backend is unreachable; realtime reloads the lists.
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Loader2, MapPin, Navigation, Truck } from 'lucide-react'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { Badge } from '../../components/ui/Badge'
import LiveTransportMap from '../../components/transport/LiveTransportMap'
import { subscribeChanges } from '../../lib/realtime'
import {
  acceptTransportOffer,
  createTransportJob,
  createTransportOffer,
  fetchJobOffers,
  fetchJobTracking,
  fetchTransportJobs,
  recordTransportLocation,
  saveTransporterProfile,
  withdrawTransportOffer,
} from '../../lib/transportApi'
import { formatLocalizedDate, formatLocalizedNumber } from '../../lib/i18nData'

const inputClass = 'w-full px-3 py-2 bg-surface border border-hairline rounded-xl text-sm text-loam focus:outline-none focus:ring-2 focus:ring-canopy'
const labelClass = 'block text-[11px] font-semibold uppercase tracking-wider text-muted mb-1'

export default function TransportMarketplace() {
  const { t, i18n } = useTranslation('farmer')
  const { profile } = useAuth()
  const { success: showSuccess, error: showError } = useToast()

  const [myJobs, setMyJobs] = useState([])
  const [openJobs, setOpenJobs] = useState([])
  const [offersByJob, setOffersByJob] = useState({})
  const [loading, setLoading] = useState(true)
  const [orderOptions, setOrderOptions] = useState([])
  const [trackingByJob, setTrackingByJob] = useState({})
  const [busy, setBusy] = useState('')

  const [jobForm, setJobForm] = useState({ origin: '', destination: '', vehicle_type: '', capacity_kg: '', scheduled_for: '', expected_price: '', order_id: '', notes: '' })
  const [offerForms, setOfferForms] = useState({})
  const [profileForm, setProfileForm] = useState({ vehicle_type: '', plate_num: '', capacity_kg: '', phone: '', service_area: '' })

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [mine, open] = await Promise.all([fetchTransportJobs('mine'), fetchTransportJobs('open')])
      setMyJobs(mine)
      setOpenJobs(open.filter((job) => job.posted_by !== profile?.id && job.posted_by !== profile?.farmer_id))
      const jobIds = [...new Set([...mine, ...open].map((job) => job.id).filter(Boolean))]
      const offerLists = await Promise.all(jobIds.map(async (jobId) => [jobId, await fetchJobOffers(jobId)]))
      setOffersByJob(Object.fromEntries(offerLists))
    } finally {
      setLoading(false)
    }
  }, [profile?.id, profile?.farmer_id])

  useEffect(() => { loadAll() }, [loadAll])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        const { data } = await supabase.from('orders').select('id, produce_listings(crop_type)').order('created_at', { ascending: false }).limit(20)
        if (active && Array.isArray(data)) {
          setOrderOptions(data.map((row) => ({ id: row.id, label: row.produce_listings?.crop_type || row.id })))
        }
      } catch {
        // Order linking is optional; manual entry still works.
      }
    })()
    return () => { active = false }
  }, [])

  useEffect(() => subscribeChanges(supabase, [
    { table: 'transport_jobs' },
    { table: 'transport_offers' },
    { table: 'transport_locations' },
  ], () => { loadAll() }), [loadAll])

  const setJobField = (key, value) => setJobForm((prev) => ({ ...prev, [key]: value }))
  const setOfferField = (jobId, key, value) => setOfferForms((prev) => ({ ...prev, [jobId]: { ...(prev[jobId] || {}), [key]: value } }))

  const handlePostJob = async (event) => {
    event.preventDefault()
    setBusy('post-job')
    try {
      const payload = {
        origin: jobForm.origin.trim(),
        destination: jobForm.destination.trim(),
        vehicle_type: jobForm.vehicle_type.trim() || null,
        capacity_kg: jobForm.capacity_kg ? Number(jobForm.capacity_kg) : null,
        scheduled_for: jobForm.scheduled_for || null,
        expected_price: jobForm.expected_price ? Number(jobForm.expected_price) : null,
        order_id: jobForm.order_id.trim() || null,
        notes: jobForm.notes.trim() || null,
      }
      const created = await createTransportJob(payload)
      if (!created) throw new Error('degraded')
      showSuccess(t('transportJobs.jobPosted'))
      setJobForm({ origin: '', destination: '', vehicle_type: '', capacity_kg: '', scheduled_for: '', expected_price: '', order_id: '', notes: '' })
      await loadAll()
    } catch {
      showError(t('transportJobs.jobFailed'))
    } finally {
      setBusy('')
    }
  }

  const handleSendOffer = async (jobId) => {
    const form = offerForms[jobId] || {}
    setBusy(`offer-${jobId}`)
    try {
      const offer = await createTransportOffer(jobId, {
        price: Number(form.price || 0),
        vehicle_type: form.vehicle_type || null,
        plate_num: form.plate_num || null,
        driver_name: form.driver_name || null,
        driver_phone: form.driver_phone || null,
        eta_hours: form.eta_hours ? Number(form.eta_hours) : null,
        message: form.message || null,
      })
      if (!offer) throw new Error('degraded')
      showSuccess(t('transportJobs.offerSent'))
      await loadAll()
    } catch {
      showError(t('transportJobs.offerFailed'))
    } finally {
      setBusy('')
    }
  }

  const handleAccept = async (offerId) => {
    setBusy(`accept-${offerId}`)
    try {
      const result = await acceptTransportOffer(offerId)
      if (!result) throw new Error('degraded')
      showSuccess(t('transportJobs.offerAccepted'))
      await loadAll()
    } catch {
      showError(t('transportJobs.offerFailed'))
    } finally {
      setBusy('')
    }
  }

  const handleWithdraw = async (offerId) => {
    setBusy(`withdraw-${offerId}`)
    try {
      const result = await withdrawTransportOffer(offerId)
      if (!result) throw new Error('degraded')
      showSuccess(t('transportJobs.offerWithdrawn'))
      await loadAll()
    } catch {
      showError(t('transportJobs.offerFailed'))
    } finally {
      setBusy('')
    }
  }

  const handleTracking = async (jobId) => {
    setBusy(`track-${jobId}`)
    try {
      const tracking = await fetchJobTracking(jobId)
      setTrackingByJob((prev) => ({ ...prev, [jobId]: tracking }))
    } finally {
      setBusy('')
    }
  }

  const handleShareLocation = (jobId) => {
    const transport = trackingByJob[jobId]?.transport
    if (!transport?.id) return
    if (!navigator.geolocation) { showError(t('transportJobs.locationFailed')); return }
    setBusy(`loc-${jobId}`)
    navigator.geolocation.getCurrentPosition(async (pos) => {
      const saved = await recordTransportLocation(transport.id, {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
        speed_kmh: pos.coords.speed != null ? Number(pos.coords.speed.toFixed(1)) : null,
        source: 'browser',
      })
      setBusy('')
      if (saved) {
        showSuccess(t('transportJobs.locationShared'))
        await handleTracking(jobId)
      } else {
        showError(t('transportJobs.locationFailed'))
      }
    }, () => { setBusy(''); showError(t('transportJobs.locationFailed')) }, { enableHighAccuracy: true, timeout: 15000 })
  }

  const handleSaveProfile = async (event) => {
    event.preventDefault()
    setBusy('profile')
    try {
      const saved = await saveTransporterProfile({
        vehicle_type: profileForm.vehicle_type.trim() || null,
        plate_num: profileForm.plate_num.trim() || null,
        capacity_kg: profileForm.capacity_kg ? Number(profileForm.capacity_kg) : null,
        phone: profileForm.phone.trim() || null,
        service_area: profileForm.service_area.trim() || null,
      })
      if (!saved) throw new Error('degraded')
      showSuccess(t('transportJobs.profileSaved'))
    } catch {
      showError(t('transportJobs.jobFailed'))
    } finally {
      setBusy('')
    }
  }

  const renderOffers = (job, { canAccept }) => {
    const offers = offersByJob[job.id] || []
    if (offers.length === 0) return <p className="text-xs text-muted">{t('transportJobs.noOffers')}</p>
    return (
      <div className="space-y-2">
        {offers.map((offer) => (
          <div key={offer.id} className="flex flex-wrap items-center gap-2 justify-between p-3 bg-canvas border border-hairline rounded-xl text-xs">
            <div className="space-y-0.5">
              <p className="font-semibold text-loam num-tabular">₹{formatLocalizedNumber(offer.price, i18n.language)}
                {offer.vehicle_type ? ` · ${offer.vehicle_type}` : ''}
                {offer.plate_num ? ` · ${offer.plate_num}` : ''}
              </p>
              <p className="text-muted">{offer.driver_name || ''}{offer.message ? ` — ${offer.message}` : ''}</p>
            </div>
            <div className="flex items-center gap-2">
              <Badge size="sm" variant={offer.status === 'accepted' ? 'success' : offer.status === 'pending' ? 'warning' : 'default'}>
                {t(`transportJobs.offerStatuses.${offer.status}`, { defaultValue: offer.status })}
              </Badge>
              {canAccept && offer.status === 'pending' && (
                <button type="button" disabled={busy === `accept-${offer.id}`} onClick={() => handleAccept(offer.id)} className="btn-canopy px-3 py-1 text-[11px]">
                  {busy === `accept-${offer.id}` ? <Loader2 className="w-3 h-3 animate-spin" /> : t('transportJobs.acceptOffer')}
                </button>
              )}
              {offer.status === 'pending' && offer.transporter_id === profile?.id && (
                <button type="button" disabled={busy === `withdraw-${offer.id}`} onClick={() => handleWithdraw(offer.id)} className="px-3 py-1 rounded-lg border border-hairline bg-surface text-[11px] font-semibold text-loam">
                  {t('transportJobs.withdrawOffer')}
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    )
  }

  const renderTracking = (job) => {
    const tracking = trackingByJob[job.id]
    if (!tracking?.transport) return null
    const transport = tracking.transport
    return (
      <div className="space-y-3">
        <LiveTransportMap latestLocation={transport.latest_location} locations={transport.locations} />
        <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
          <span>{transport.driver || ''}{transport.plate_num ? ` · ${transport.plate_num}` : ''}</span>
          {transport.last_location_at && (
            <span className="inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
              {t('transportJobs.lastPing')}: {formatLocalizedDate(transport.last_location_at, i18n.language)}
            </span>
          )}
          <button type="button" onClick={() => handleShareLocation(job.id)} disabled={busy === `loc-${job.id}`} className="btn-canopy px-3 py-1.5 text-[11px] gap-1.5 ml-auto">
            <Navigation className="w-3.5 h-3.5" strokeWidth={1.75} />
            {t('transportJobs.shareLocation')}
          </button>
        </div>
      </div>
    )
  }

  const jobHeader = (job) => (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 className="font-semibold text-loam">
          {t('transportJobs.fromTo', { origin: job.origin, destination: job.destination })}
        </h3>
        <p className="text-xs text-muted mt-1 num-tabular">
          {[job.vehicle_type, job.capacity_kg ? `${formatLocalizedNumber(job.capacity_kg, i18n.language)} kg` : '', job.expected_price ? `₹${formatLocalizedNumber(job.expected_price, i18n.language)}` : '', job.scheduled_for ? formatLocalizedDate(job.scheduled_for, i18n.language) : ''].filter(Boolean).join(' · ')}
        </p>
      </div>
      <Badge size="sm" variant={job.status === 'open' ? 'warning' : job.status === 'delivered' ? 'success' : 'primary'}>
        {t(`transportJobs.statuses.${job.status}`, { defaultValue: job.status })}
      </Badge>
    </div>
  )

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('transportJobs.eyebrow')}</p>
        <h1 className="text-3xl font-display font-semibold text-loam mt-1">{t('transportJobs.title')}</h1>
        <p className="text-muted text-sm mt-1">{t('transportJobs.subtitle')}</p>
      </div>

      <form onSubmit={handlePostJob} className="plane-1 p-6 space-y-4">
        <h2 className="font-display text-lg font-semibold text-loam flex items-center gap-2">
          <Truck className="w-5 h-5 text-canopy" strokeWidth={1.75} /> {t('transportJobs.postJobTitle')}
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div><label className={labelClass} htmlFor="tj-origin">{t('transportJobs.origin')}</label>
            <input id="tj-origin" required value={jobForm.origin} onChange={(e) => setJobField('origin', e.target.value)} className={inputClass} /></div>
          <div><label className={labelClass} htmlFor="tj-destination">{t('transportJobs.destination')}</label>
            <input id="tj-destination" required value={jobForm.destination} onChange={(e) => setJobField('destination', e.target.value)} className={inputClass} /></div>
          <div><label className={labelClass} htmlFor="tj-vehicle">{t('transportJobs.vehicleType')}</label>
            <input id="tj-vehicle" value={jobForm.vehicle_type} onChange={(e) => setJobField('vehicle_type', e.target.value)} className={inputClass} /></div>
          <div><label className={labelClass} htmlFor="tj-capacity">{t('transportJobs.capacityKg')}</label>
            <input id="tj-capacity" type="number" min="0" value={jobForm.capacity_kg} onChange={(e) => setJobField('capacity_kg', e.target.value)} className={inputClass} /></div>
          <div><label className={labelClass} htmlFor="tj-date">{t('transportJobs.scheduledFor')}</label>
            <input id="tj-date" type="date" value={jobForm.scheduled_for} onChange={(e) => setJobField('scheduled_for', e.target.value)} className={inputClass} /></div>
          <div><label className={labelClass} htmlFor="tj-price">{t('transportJobs.expectedPrice')}</label>
            <input id="tj-price" type="number" min="0" value={jobForm.expected_price} onChange={(e) => setJobField('expected_price', e.target.value)} className={inputClass} /></div>
          <div className="sm:col-span-2"><label className={labelClass} htmlFor="tj-order">{t('transportJobs.orderIdOptional')}</label>
            <input id="tj-order" list="tj-order-options" placeholder={t('transportJobs.orderIdPlaceholder')} value={jobForm.order_id} onChange={(e) => setJobField('order_id', e.target.value)} className={inputClass} />
            <datalist id="tj-order-options">{orderOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</datalist></div>
          <div className="sm:col-span-2"><label className={labelClass} htmlFor="tj-notes">{t('transportJobs.notes')}</label>
            <input id="tj-notes" value={jobForm.notes} onChange={(e) => setJobField('notes', e.target.value)} className={inputClass} /></div>
        </div>
        <button type="submit" disabled={busy === 'post-job'} className="btn-canopy px-5 py-2.5 text-xs gap-2 disabled:opacity-60">
          {busy === 'post-job' ? <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} /> : <Truck className="w-4 h-4" strokeWidth={1.75} />}
          {t('transportJobs.postJob')}
        </button>
      </form>

      {loading ? (
        <div className="flex items-center justify-center py-16"><Loader2 className="animate-spin w-7 h-7 text-canopy" strokeWidth={1.75} /></div>
      ) : (
        <>
          <section className="space-y-4">
            <h2 className="font-display text-lg font-semibold text-loam">{t('transportJobs.myJobsTitle')}</h2>
            {myJobs.length === 0 ? (
              <div className="plane-1 p-8 text-center text-sm text-muted">{t('transportJobs.noJobs')}</div>
            ) : myJobs.map((job) => (
              <div key={job.id} className="plane-1 p-5 space-y-4">
                {jobHeader(job)}
                {renderOffers(job, { canAccept: true })}
                {job.status !== 'open' && (
                  <div className="space-y-3">
                    {renderTracking(job)}
                    <button type="button" disabled={busy === `track-${job.id}`} onClick={() => handleTracking(job.id)} className="px-3 py-1.5 rounded-lg border border-hairline bg-surface text-xs font-semibold text-loam inline-flex items-center gap-1.5">
                      <Navigation className="w-3.5 h-3.5" strokeWidth={1.75} /> {t('transportJobs.trackingTitle')}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </section>

          <section className="space-y-4">
            <h2 className="font-display text-lg font-semibold text-loam">{t('transportJobs.openJobsTitle')}</h2>
            {openJobs.length === 0 ? (
              <div className="plane-1 p-8 text-center text-sm text-muted">{t('transportJobs.noOpenJobs')}</div>
            ) : openJobs.map((job) => {
              const form = offerForms[job.id] || {}
              return (
                <div key={job.id} className="plane-1 p-5 space-y-4">
                  {jobHeader(job)}
                  {renderOffers(job, { canAccept: false })}
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
                    <div><label className={labelClass}>{t('transportJobs.yourOfferPrice')}</label>
                      <input type="number" min="0" value={form.price || ''} onChange={(e) => setOfferField(job.id, 'price', e.target.value)} className={inputClass} /></div>
                    <div><label className={labelClass}>{t('transportJobs.vehicleType')}</label>
                      <input value={form.vehicle_type || ''} onChange={(e) => setOfferField(job.id, 'vehicle_type', e.target.value)} className={inputClass} /></div>
                    <div><label className={labelClass}>{t('transportJobs.plateNumber')}</label>
                      <input value={form.plate_num || ''} onChange={(e) => setOfferField(job.id, 'plate_num', e.target.value)} className={inputClass} /></div>
                    <div><label className={labelClass}>{t('transportJobs.driverName')}</label>
                      <input value={form.driver_name || ''} onChange={(e) => setOfferField(job.id, 'driver_name', e.target.value)} className={inputClass} /></div>
                    <div><label className={labelClass}>{t('transportJobs.driverPhone')}</label>
                      <input value={form.driver_phone || ''} onChange={(e) => setOfferField(job.id, 'driver_phone', e.target.value)} className={inputClass} /></div>
                    <div><label className={labelClass}>{t('transportJobs.etaHours')}</label>
                      <input type="number" min="0" value={form.eta_hours || ''} onChange={(e) => setOfferField(job.id, 'eta_hours', e.target.value)} className={inputClass} /></div>
                    <div className="col-span-2 md:col-span-3"><label className={labelClass}>{t('transportJobs.offerMessage')}</label>
                      <input value={form.message || ''} onChange={(e) => setOfferField(job.id, 'message', e.target.value)} className={inputClass} /></div>
                  </div>
                  <button type="button" disabled={busy === `offer-${job.id}`} onClick={() => handleSendOffer(job.id)} className="btn-canopy px-5 py-2.5 text-xs gap-2 disabled:opacity-60">
                    {busy === `offer-${job.id}` ? <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} /> : <Truck className="w-4 h-4" strokeWidth={1.75} />}
                    {t('transportJobs.sendOffer')}
                  </button>
                </div>
              )
            })}
          </section>

          <form onSubmit={handleSaveProfile} className="plane-1 p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-loam">{t('transportJobs.transporterProfileTitle')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div><label className={labelClass}>{t('transportJobs.vehicleType')}</label>
                <input value={profileForm.vehicle_type} onChange={(e) => setProfileForm({ ...profileForm, vehicle_type: e.target.value })} className={inputClass} /></div>
              <div><label className={labelClass}>{t('transportJobs.plateNumber')}</label>
                <input value={profileForm.plate_num} onChange={(e) => setProfileForm({ ...profileForm, plate_num: e.target.value })} className={inputClass} /></div>
              <div><label className={labelClass}>{t('transportJobs.capacityKg')}</label>
                <input type="number" min="0" value={profileForm.capacity_kg} onChange={(e) => setProfileForm({ ...profileForm, capacity_kg: e.target.value })} className={inputClass} /></div>
              <div><label className={labelClass}>{t('transportJobs.driverPhone')}</label>
                <input value={profileForm.phone} onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })} className={inputClass} /></div>
              <div className="sm:col-span-2"><label className={labelClass}>{t('transportJobs.serviceArea')}</label>
                <input value={profileForm.service_area} onChange={(e) => setProfileForm({ ...profileForm, service_area: e.target.value })} className={inputClass} /></div>
            </div>
            <button type="submit" disabled={busy === 'profile'} className="btn-canopy px-5 py-2.5 text-xs gap-2 disabled:opacity-60">
              {busy === 'profile' ? <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.75} /> : <Truck className="w-4 h-4" strokeWidth={1.75} />}
              {t('transportJobs.saveProfile')}
            </button>
          </form>
        </>
      )}
    </div>
  )
}
