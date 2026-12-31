// Shared — Live Delivery Tracker
// AgriMart does not recruit transporters: this page only tracks deliveries.
// Lists the signed-in farmer/buyer's in-transit orders (GET
// /transport/my-deliveries), shows the courier's live GPS position on the
// map (polling + Supabase realtime), status timeline, distance travelled,
// current speed and ETA. When no real shipment exists yet it runs a clearly
// labelled simulated shipment so the tracker can be reviewed end-to-end.
import { useState, useEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../../lib/supabaseClient'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../../components/ui/Toast'
import { StatusBadge } from '../../components/ui'
import { fetchMyDeliveries, fetchTransportByOrder, recordTransportLocation } from '../../lib/transportApi'
import { subscribeToOrder } from '../../lib/realtime'
import { formatCoordinate } from '../../lib/transport'
import LiveTransportMap from '../../components/transport/LiveTransportMap'
import {
  translateCrop, translateDistrict, formatLocalizedNumber, formatLocalizedDate,
} from '../../lib/i18nData'
import {
  Truck, MapPin, Navigation, Gauge, Route as RouteIcon, Clock3, RefreshCw,
  LocateFixed, CheckCircle2, Package,
} from 'lucide-react'

const TIMELINE_STEPS = ['Pending', 'Accepted', 'Dispatched', 'Completed']

const DISTRICT_COORDS = {
  kolar: [13.1362, 78.1291],
  bangalore: [12.9716, 77.5946],
  bengaluru: [12.9716, 77.5946],
  mysore: [12.2958, 76.6394],
  mysuru: [12.2958, 76.6394],
  mandya: [12.5218, 76.8951],
  tumkur: [13.3379, 77.118],
  hassan: [13.0033, 76.1004],
  hubli: [15.3647, 75.124],
  dharwad: [15.4589, 75.0078],
  belgaum: [15.85, 74.5],
  raichur: [16.2076, 77.3507],
  bellary: [15.1394, 76.9214],
  nashik: [19.9975, 73.7898],
  pune: [18.5204, 73.8567],
  mumbai: [19.076, 72.8777],
  ludhiana: [30.9005, 75.8573],
  hyderabad: [17.385, 78.4867],
  chennai: [13.0827, 80.2707],
  delhi: [28.6139, 77.209],
}

const DEMO_ROUTE = [
  [13.1362, 78.1291],   // Kolar
  [13.05, 77.9],
  [12.98, 77.72],
  [12.9716, 77.5946],   // Bengaluru
]

function haversineKm(a, b) {
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(b[0] - a[0])
  const dLng = toRad(b[1] - a[1])
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}

function coordsFor(text) {
  if (!text) return null
  const lower = String(text).toLowerCase()
  const key = Object.keys(DISTRICT_COORDS).find((k) => lower.includes(k))
  return key ? DISTRICT_COORDS[key] : null
}

function DeliveryTracker() {
  // Live schema stores dispatch as a timestamp; older rows may carry text.
  const dispatchLabel = (value) => {
    if (!value) return ''
    return Number.isNaN(Date.parse(value)) ? value : formatLocalizedDate(value, i18n.language)
  }
  const { t, i18n } = useTranslation(['common', 'buyer'])
  const { t: td } = useTranslation('data')
  const toast = useToast()
  const { user, profile } = useAuth()
  const [deliveries, setDeliveries] = useState([])
  const [selectedId, setSelectedId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)
  const [sendingPing, setSendingPing] = useState(false)
  const [demoStep, setDemoStep] = useState(1)
  const pollRef = useRef(null)

  const loadDeliveries = async () => {
    try {
      const rows = await fetchMyDeliveries()
      setDeliveries(Array.isArray(rows) ? rows : [])
      setFailed(false)
      return rows
    } catch {
      setFailed(true)
      return []
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { loadDeliveries() }, [])

  const selected = useMemo(
    () => deliveries.find((d) => String(d.order_id || d.id) === String(selectedId)) || deliveries[0] || null,
    [deliveries, selectedId]
  )
  const demoMode = !loading && deliveries.length === 0

  // Keep the first delivery selected by default.
  useEffect(() => {
    if (!selectedId && deliveries[0]) {
      setSelectedId(String(deliveries[0].order_id || deliveries[0].id))
    }
  }, [deliveries, selectedId])

  // Simulated courier movement for the demo shipment (ping-pongs the route).
  const demoDirectionRef = useRef(1)
  useEffect(() => {
    if (!demoMode) return undefined
    const timer = window.setInterval(() => {
      setDemoStep((step) => {
        let next = step + demoDirectionRef.current
        if (next >= DEMO_ROUTE.length - 1) { next = DEMO_ROUTE.length - 1; demoDirectionRef.current = -1 }
        if (next <= 0) { next = 0; demoDirectionRef.current = 1 }
        return next
      })
    }, 3000)
    return () => window.clearInterval(timer)
  }, [demoMode])

  // Live updates: poll the deliveries list + realtime order changes.
  useEffect(() => {
    if (demoMode) return undefined
    pollRef.current = window.setInterval(() => { loadDeliveries() }, 5000)
    return () => window.clearInterval(pollRef.current)
  }, [demoMode])

  useEffect(() => {
    if (!selected?.order_id || demoMode) return undefined
    return subscribeToOrder(supabase, selected.order_id, () => { loadDeliveries() })
  }, [selected?.order_id, demoMode])

  const transport = selected?.transport || null

  const demoLocations = useMemo(() => {
    if (!demoMode) return []
    // Newest-first, matching the API shape the stats math expects.
    return DEMO_ROUTE.slice(0, demoStep + 1)
      .map(([lat, lng], idx) => ({
        lat, lng, recorded_at: new Date(Date.now() - (demoStep - idx) * 30 * 60000).toISOString(),
      }))
      .reverse()
  }, [demoMode, demoStep])

  const locations = demoMode ? demoLocations : (transport?.locations || [])
  const latestLocation = demoMode
    ? demoLocations[demoLocations.length - 1]
    : transport?.latest_location

  const stats = useMemo(() => {
    const points = (locations || [])
      .filter((l) => Number.isFinite(Number(l.lat)) && Number.isFinite(Number(l.lng)))
      .map((l) => [Number(l.lat), Number(l.lng)])
    // locations arrive newest-first from the API; walk oldest -> newest.
    const ordered = [...points].reverse()
    let travelled = 0
    for (let i = 1; i < ordered.length; i++) travelled += haversineKm(ordered[i - 1], ordered[i])

    let speed = transport?.latest_location?.speed_kmh ?? null
    if (speed == null && ordered.length >= 2 && locations.length >= 2) {
      const [a, b] = [locations[1], locations[0]]
      const dtHours = (new Date(b.recorded_at || Date.now()) - new Date(a.recorded_at || Date.now())) / 3600000
      if (dtHours > 0) speed = haversineKm([Number(a.lat), Number(a.lng)], [Number(b.lat), Number(b.lng)]) / dtHours
    }

    const destinationCoords = coordsFor(transport?.destination)
      || (demoMode ? DEMO_ROUTE[DEMO_ROUTE.length - 1] : null)
    const latestPoint = latestLocation ? [Number(latestLocation.lat), Number(latestLocation.lng)] : null
    const remaining = latestPoint && destinationCoords ? haversineKm(latestPoint, destinationCoords) : null
    const etaHours = remaining != null && speed && speed > 1 ? remaining / speed : null
    return { travelled, speed, remaining, etaHours }
  }, [locations, latestLocation, transport, demoMode])

  const orderStatus = selected?.status || (demoMode ? 'Dispatched' : 'Pending')
  const currentIdx = Math.max(0, TIMELINE_STEPS.findIndex(
    (s) => s.toLowerCase() === String(orderStatus).toLowerCase()
  ))
  const fmt = (v) => formatLocalizedNumber(v, i18n.language)

  const handleSendLocation = () => {
    if (!transport?.id || sendingPing) return
    if (!navigator.geolocation) {
      toast.error(t('common:trackDelivery.locationUnavailable'))
      return
    }
    setSendingPing(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const result = await recordTransportLocation(transport.id, {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          speed_kmh: pos.coords.speed != null ? Math.round(pos.coords.speed * 3.6) : null,
          heading: pos.coords.heading ?? null,
          source: 'browser',
        })
        setSendingPing(false)
        if (result) {
          toast.success(t('common:trackDelivery.locationSent'))
          loadDeliveries()
        } else {
          toast.error(t('common:trackDelivery.locationError'))
        }
      },
      () => {
        setSendingPing(false)
        toast.error(t('common:trackDelivery.locationDenied'))
      },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  if (loading) {
    return <div className="plane-1 p-10 text-center text-sm text-muted">{t('common:trackDelivery.loading')}</div>
  }

  return (
    <div className="space-y-6 pb-16">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-canopy">{t('common:trackDelivery.eyebrow')}</p>
          <h1 className="font-display text-3xl font-semibold text-loam mt-1">{t('common:trackDelivery.title')}</h1>
          <p className="text-sm text-muted mt-1">{t('common:trackDelivery.subtitle')}</p>
        </div>
        <button
          type="button"
          onClick={() => loadDeliveries()}
          className="px-3.5 py-2 rounded-lg border border-hairline bg-surface hover:bg-oat text-xs font-medium text-loam inline-flex items-center gap-1.5 shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
          {t('common:actions.refresh')}
        </button>
      </div>

      {failed && !demoMode && (
        <div role="alert" className="plane-1 p-5 bg-status-dispute/5 border-status-dispute/20">
          <p className="text-sm text-status-dispute">{t('common:trackDelivery.loadError')}</p>
        </div>
      )}

      {demoMode && (
        <div className="plane-1 p-4 bg-oat flex items-center gap-2.5 text-xs text-muted">
          <Truck className="w-4 h-4 text-terracotta shrink-0" strokeWidth={1.75} />
          <span>{t('common:trackDelivery.demoNotice')}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Delivery list */}
        <div className="lg:col-span-4 plane-1 p-5 space-y-3">
          <h2 className="font-display text-lg font-semibold text-loam flex items-center gap-2">
            <Package className="w-5 h-5 text-canopy" strokeWidth={1.75} />
            {t('common:trackDelivery.activeDeliveries')}
          </h2>
          {demoMode ? (
            <div className="p-3.5 rounded-xl bg-canopy-tint border border-canopy/20 text-sm">
              <p className="font-mono text-xs font-semibold text-canopy num-tabular">
                {t('buyer:tracking.orderNumber', { id: 'ORD-DEMO-101' })}
              </p>
              <p className="text-xs text-loam mt-1">
                {t('buyer:tracking.shipmentTracker', { crop: translateCrop(td, 'Tomato') })}
              </p>
              <p className="text-[11px] text-muted mt-0.5">Kolar → Bengaluru · {fmt(120)} {t('common:units.kg')}</p>
            </div>
          ) : deliveries.length === 0 ? (
            <p className="text-sm text-muted">{t('common:trackDelivery.noDeliveries')}</p>
          ) : (
            deliveries.map((d) => {
              const id = String(d.order_id || d.id)
              const active = selected && String(selected.order_id || selected.id) === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedId(id)}
                  className={`w-full text-left p-3.5 rounded-xl border text-sm transition-colors ${
                    active ? 'bg-canopy-tint border-canopy/25' : 'bg-canvas border-hairline hover:bg-oat'
                  }`}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-loam num-tabular">
                      {t('buyer:tracking.orderNumber', { id })}
                    </span>
                    <StatusBadge status={d.status} size="sm" />
                  </span>
                  <span className="block text-xs text-muted mt-1">
                    {d.crop_type ? translateCrop(td, d.crop_type) : t('common:defaults.produce')}
                    {d.qty != null ? ` · ${fmt(d.qty)} ${t('common:units.kg')}` : ''}
                    {d.district ? ` · ${translateDistrict(td, d.district)}` : ''}
                  </span>
                  {d.transport?.dispatch && (
                    <span className="block text-[11px] text-canopy font-medium mt-1">
                      {t('buyer:tracking.liveTitle')} · {dispatchLabel(d.transport.dispatch)}
                    </span>
                  )}
                </button>
              )
            })
          )}
        </div>

        {/* Live map + stats */}
        <div className="lg:col-span-8 space-y-5">
          <div className="plane-1 p-5 space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="font-display text-lg font-semibold text-loam flex items-center gap-2.5">
                <Truck className="w-5 h-5 text-canopy" strokeWidth={1.75} />
                {t('buyer:tracking.liveTitle')}
                {transport?.dispatch && <StatusBadge status={dispatchLabel(transport.dispatch)} size="sm" />}
                {demoMode && (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-oat text-muted">
                    {t('common:trackDelivery.demoBadge')}
                  </span>
                )}
              </h2>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-canopy">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-canopy opacity-60" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-canopy" />
                </span>
                {t('common:trackDelivery.live')}
              </span>
            </div>

            {latestLocation ? (
              <LiveTransportMap latestLocation={latestLocation} locations={locations} heightClass="h-72" />
            ) : (
              <div className="h-72 rounded-xl bg-oat border border-dashed border-hairline flex items-center justify-center text-sm text-muted px-6 text-center">
                {t('common:trackDelivery.waitingForPing')}
              </div>
            )}

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded-xl bg-oat/70 border border-hairline">
                <RouteIcon className="w-4 h-4 text-canopy mx-auto mb-1" strokeWidth={1.75} />
                <p className="font-mono text-base font-bold text-loam num-tabular">{fmt(Math.round(stats.travelled * 10) / 10)} km</p>
                <p className="text-[11px] text-muted">{t('common:trackDelivery.distanceTravelled')}</p>
              </div>
              <div className="p-3 rounded-xl bg-oat/70 border border-hairline">
                <Gauge className="w-4 h-4 text-canopy mx-auto mb-1" strokeWidth={1.75} />
                <p className="font-mono text-base font-bold text-loam num-tabular">
                  {stats.speed != null ? `${fmt(Math.round(stats.speed))} km/h` : '—'}
                </p>
                <p className="text-[11px] text-muted">{t('common:trackDelivery.currentSpeed')}</p>
              </div>
              <div className="p-3 rounded-xl bg-oat/70 border border-hairline">
                <Navigation className="w-4 h-4 text-canopy mx-auto mb-1" strokeWidth={1.75} />
                <p className="font-mono text-base font-bold text-loam num-tabular">
                  {stats.remaining != null ? `${fmt(Math.round(stats.remaining * 10) / 10)} km` : '—'}
                </p>
                <p className="text-[11px] text-muted">{t('common:trackDelivery.remainingDistance')}</p>
              </div>
              <div className="p-3 rounded-xl bg-oat/70 border border-hairline">
                <Clock3 className="w-4 h-4 text-canopy mx-auto mb-1" strokeWidth={1.75} />
                <p className="font-mono text-base font-bold text-loam num-tabular">
                  {stats.etaHours != null ? `~${fmt(Math.round(stats.etaHours * 10) / 10)} h` : '—'}
                </p>
                <p className="text-[11px] text-muted">{t('common:trackDelivery.estimatedArrival')}</p>
              </div>
            </div>

            <div className="space-y-2 text-sm">
              {(transport?.driver || transport?.plate_num) && (
                <div className="flex justify-between">
                  <span className="text-muted">{t('buyer:tracking.liveDriver')}</span>
                  <span className="font-medium text-loam">{transport.driver}{transport.plate_num ? ` · ${transport.plate_num}` : ''}</span>
                </div>
              )}
              {transport?.origin && (
                <div className="flex justify-between gap-3">
                  <span className="text-muted shrink-0">{t('common:trackDelivery.origin')}</span>
                  <span className="font-medium text-loam text-right truncate">{transport.origin}</span>
                </div>
              )}
              {transport?.destination && (
                <div className="flex justify-between gap-3">
                  <span className="text-muted shrink-0">{t('common:trackDelivery.destination')}</span>
                  <span className="font-medium text-loam text-right truncate">{transport.destination}</span>
                </div>
              )}
              {latestLocation && (
                <div className="flex justify-between">
                  <span className="text-muted">{t('buyer:tracking.liveCoordinates')}</span>
                  <span className="font-mono text-loam num-tabular">
                    {formatCoordinate(latestLocation.lat)}, {formatCoordinate(latestLocation.lng)}
                  </span>
                </div>
              )}
              {(transport?.last_location_at || latestLocation?.recorded_at) && (
                <div className="flex justify-between">
                  <span className="text-muted">{t('buyer:tracking.liveUpdated')}</span>
                  <span className="font-medium text-loam flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-canopy" strokeWidth={1.75} />
                    {formatLocalizedDate(transport?.last_location_at || latestLocation.recorded_at, i18n.language)}
                  </span>
                </div>
              )}
            </div>

            {transport?.id && (
              <button
                type="button"
                onClick={handleSendLocation}
                disabled={sendingPing}
                className="btn-canopy text-xs px-4 py-2 inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <LocateFixed className="w-4 h-4" strokeWidth={1.75} />
                {sendingPing ? t('common:trackDelivery.sendingLocation') : t('common:trackDelivery.sendLocation')}
              </button>
            )}
          </div>

          {/* Status timeline */}
          <div className="plane-1 p-6">
            <h2 className="font-display text-lg font-semibold text-loam mb-5">{t('buyer:tracking.timelineTitle')}</h2>
            <div className="flex items-start">
              {TIMELINE_STEPS.map((step, idx) => {
                const done = idx <= currentIdx
                const stepKey = step.toLowerCase()
                return (
                  <div key={step} className="flex-1 flex flex-col items-center text-center">
                    <div className="flex items-center w-full">
                      <div className={`h-0.5 flex-1 ${idx === 0 ? 'bg-transparent' : done ? 'bg-canopy' : 'bg-hairline'}`} />
                      <div className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center border ${
                        done ? 'bg-canopy text-accent-ink border-canopy' : 'bg-oat text-muted border-hairline'
                      }`}>
                        <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                      </div>
                      <div className={`h-0.5 flex-1 ${idx === TIMELINE_STEPS.length - 1 ? 'bg-transparent' : done ? 'bg-canopy' : 'bg-hairline'}`} />
                    </div>
                    <p className={`text-xs font-semibold mt-2 ${done ? 'text-loam' : 'text-muted'}`}>
                      {t(`buyer:tracking.steps.${stepKey}.title`)}
                    </p>
                    <p className="text-[11px] text-muted mt-0.5 px-1 hidden sm:block">
                      {t(`buyer:tracking.steps.${stepKey}.desc`)}
                    </p>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default DeliveryTracker
