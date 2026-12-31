import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LocateFixed, MapPin, Maximize2, Minimize2, Loader2, Crosshair, Undo2, Trash2 } from 'lucide-react'
import { MapContainer, TileLayer, Marker, Circle, ScaleControl, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import { districtCenters, parseCoordinates, samePoint, validPoint } from '../../lib/farmLocation'
import './farmLocation.css'

// Custom green farm-pin icon
const farmIcon = L.divIcon({
  className: '',
  html: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 36" width="32" height="48">
    <path d="M12 0C5.373 0 0 5.373 0 12c0 9 12 24 12 24S24 21 24 12C24 5.373 18.627 0 12 0z"
      style="fill:var(--accent-primary);stroke:var(--bg-surface)" stroke-width="1.5"/>
    <circle cx="12" cy="12" r="5" style="fill:var(--bg-surface)"/>
    <circle cx="12" cy="12" r="3" style="fill:var(--accent-primary)"/>
  </svg>`,
  iconSize: [32, 48],
  iconAnchor: [16, 48],
  popupAnchor: [0, -48],
})

function mapPoint(latlng) {
  const { lat, lng } = latlng.wrap()
  return { lat: +lat.toFixed(6), lng: +lng.toFixed(6) }
}

function MapEvents({ select, district, pinned, t }) {
  const map = useMapEvents({
    click: event => select(mapPoint(event.latlng)),
  })
  const previous = useRef(district)
  useEffect(() => {
    if (previous.current !== district && !pinned && districtCenters[district]) {
      map.setView(districtCenters[district], 10, { animate: false })
    }
    previous.current = district
  }, [district, pinned, map])
  useEffect(() => {
    const element = map.getContainer()
    element.setAttribute('aria-label', t('title'))
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    observer.observe(element)
    return () => observer.disconnect()
  }, [map, t])
  return null
}

const format = point => point ? point.lat + ', ' + point.lng : ''

export default function FarmLocation({ value, saved, district, onChange, onPending, disabled }) {
  const { t } = useTranslation('farmer', { keyPrefix: 'farmMap' })
  const [map, setMap] = useState(null)
  const [expanded, setExpanded] = useState(false)
  const [accuracy, setAccuracy] = useState(null)
  const [error, setError] = useState('')
  const [tilesFailed, setTilesFailed] = useState(false)
  const [locating, setLocating] = useState(false)
  const [draft, setDraft] = useState(null)
  const request = useRef(0)
  const panel = useRef(null)
  const changed = !samePoint(value, saved)
  const editing = draft !== null && draft !== format(value)
  const center = districtCenters[district]

  useEffect(() => { onPending(locating || editing) }, [locating, editing, onPending])
  useEffect(() => () => { request.current++ }, [])
  useEffect(() => {
    if (!expanded) return
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function handleKey(event) {
      if (event.key === 'Escape') setExpanded(false)
      if (event.key !== 'Tab') return
      const items = panel.current.querySelectorAll('button:not(:disabled), a[href], [tabindex="0"]')
      const first = items[0]
      const last = items[items.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', handleKey)
    return () => {
      document.body.style.overflow = overflow
      document.removeEventListener('keydown', handleKey)
    }
  }, [expanded])

  function cancelGPS() {
    request.current++
    setLocating(false)
  }

  function focus(point, zoom = 17) {
    map?.setView(point, zoom, { animate: false })
  }

  function select(point, meters = null) {
    if (disabled) return
    cancelGPS()
    if (point && !validPoint(point)) return setError('invalid')
    setError('')
    setDraft(null)
    setAccuracy(meters)
    onChange(point)
  }

  function locate() {
    if (!navigator.geolocation) return setError('unavailable')
    const id = ++request.current
    setLocating(true)
    setError('')
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (id !== request.current) return
      const point = { lat: +coords.latitude.toFixed(6), lng: +coords.longitude.toFixed(6) }
      select(point, Math.ceil(coords.accuracy))
      if (validPoint(point)) focus(point, coords.accuracy > 200 ? 14 : 17)
    }, () => {
      if (id !== request.current) return
      setLocating(false)
      setError('unavailable')
    }, { enableHighAccuracy: true, timeout: 15000 })
  }

  function applyCoordinates() {
    const point = parseCoordinates(draft ?? format(value))
    if (!point) return setError('invalid')
    select(point)
    focus(point)
  }

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3 text-sm text-loam">
      <legend className="font-semibold">{t('title')}</legend>
      <p className="text-xs text-muted">{t('help')}</p>
      <div ref={panel} className={'farm-picker' + (expanded ? ' is-expanded' : '')}
        role={expanded ? 'dialog' : 'group'} aria-modal={expanded || undefined} aria-label={t('title')}>
        <MapContainer ref={setMap} center={value || center || [14.7, 76.1]} zoom={value ? 17 : center ? 10 : 7}
          minZoom={3} maxZoom={19} scrollWheelZoom={expanded} className="h-full w-full"
          maxBounds={[[-85.051129, -180], [85.051129, 180]]} maxBoundsViscosity={1}>
          <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19}
            eventHandlers={{ tileerror: () => setTilesFailed(true), tileload: () => setTilesFailed(false) }} />
          <ScaleControl imperial={false} position="bottomleft" />
          <MapEvents select={select} district={district} pinned={!!value} t={t} />
          {value && accuracy > 0 && <Circle center={value} radius={accuracy} interactive={false}
            pathOptions={{ color: '#1b6542', weight: 1, fillOpacity: 0.12 }} />}
          {value && <Marker position={value} icon={farmIcon} draggable={!disabled} title={t('title')}
            eventHandlers={{ dragend: event => select(mapPoint(event.target.getLatLng())) }} />}
        </MapContainer>
        <Crosshair size={22} className="farm-target" aria-hidden="true" />
        <div className="farm-tools">
          <button type="button" title={t(expanded ? 'collapse' : 'expand')} aria-label={t(expanded ? 'collapse' : 'expand')}
            onClick={() => setExpanded(!expanded)}>
            {expanded ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
          </button>
          {value && <button type="button" title={t('recenter')} aria-label={t('recenter')}
            onClick={() => focus(value, Math.max(map.getZoom(), 17))}><MapPin size={19} /></button>}
        </div>
        <div className="farm-actions">
          <button type="button" onClick={locating ? cancelGPS : locate}>
            {locating ? <Loader2 className="animate-spin" size={16} /> : <LocateFixed size={16} />}
            {t(locating ? 'cancel' : 'locate')}
          </button>
          <button type="button" disabled={!map} onClick={() => select(mapPoint(map.getCenter()))}>
            <Crosshair size={16} />{t('center')}
          </button>
        </div>
        {expanded && <button type="button" className="farm-done" onClick={() => setExpanded(false)}>{t('done')}</button>}
        {(error || tilesFailed) && <p className="farm-warning" role="alert">{t(error || 'tiles')}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs">
        <span role="status" className="mr-auto font-medium text-canopy">
          {locating ? t('locating') : editing ? t('apply') : changed ? t('unsaved') : value ? t('saved') : t('empty')}
          {value && accuracy > 0 && ' · ±' + accuracy + ' m'}
        </span>
        {(changed || editing) && <button type="button" className="inline-flex items-center gap-1" onClick={() => {
          select(saved)
          if (saved) focus(saved)
        }}><Undo2 size={14} />{t('undo')}</button>}
        {value && <button type="button" className="inline-flex items-center gap-1 text-terracotta"
          onClick={() => select(null)}><Trash2 size={14} />{t('clear')}</button>}
      </div>
      <div className="flex gap-2">
        <input aria-label={t('coordinates')} placeholder={t('coordinates')} value={draft ?? format(value)}
          onChange={event => { cancelGPS(); setDraft(event.target.value); setError('') }}
          onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); applyCoordinates() } }}
          className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-surface border border-hairline num-tabular" />
        <button type="button" className="px-3 py-2 bg-canopy-tint rounded-lg font-semibold text-canopy"
          onClick={applyCoordinates}>{t('pin')}</button>
      </div>
    </fieldset>
  )
}
