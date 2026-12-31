// Live vehicle position on OpenStreetMap tiles. Renders the latest ping,
// recent trail and (optionally) job origin/destination markers.
import { useEffect } from 'react'
import { MapContainer, TileLayer, Marker, Polyline, useMap } from 'react-leaflet'
import L from 'leaflet'
import { validLatLng } from '../../lib/transport'

const vehicleIcon = L.divIcon({
  className: '',
  html: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 36" width="28" height="42">
    <path d="M12 0C5.373 0 0 5.373 0 12c0 9 12 24 12 24S24 21 24 12C24 5.373 18.627 0 12 0z"
      style="fill:var(--accent-secondary);stroke:var(--bg-surface)" stroke-width="1.5"/>
    <circle cx="12" cy="12" r="5" style="fill:var(--bg-surface)"/>
    <circle cx="12" cy="12" r="3" style="fill:var(--accent-secondary)"/>
  </svg>`,
  iconSize: [28, 42],
  iconAnchor: [14, 42],
  popupAnchor: [0, -42],
})

function Recenter({ point }) {
  const map = useMap()
  useEffect(() => {
    if (point) map.setView(point, Math.max(map.getZoom(), 11), { animate: true })
    // Only recenter when the ping actually changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [point?.[0], point?.[1]])
  return null
}

export default function LiveTransportMap({ latestLocation, locations = [], heightClass = 'h-56' }) {
  const latest = latestLocation && validLatLng(latestLocation.lat, latestLocation.lng)
    ? [Number(latestLocation.lat), Number(latestLocation.lng)]
    : null
  if (!latest) return null
  const trail = locations
    .filter((loc) => validLatLng(loc.lat, loc.lng))
    .slice(0, 25)
    .map((loc) => [Number(loc.lat), Number(loc.lng)])
    .reverse()
  return (
    <MapContainer center={latest} zoom={12} className={`${heightClass} w-full rounded-xl overflow-hidden`} scrollWheelZoom={false}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        maxZoom={19}
      />
      {trail.length > 1 && <Polyline positions={trail} pathOptions={{ color: '#1b6542', weight: 3, opacity: 0.7 }} />}
      <Marker position={latest} icon={vehicleIcon} />
      <Recenter point={latest} />
    </MapContainer>
  )
}
