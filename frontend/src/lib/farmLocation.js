// Approximate navigation targets only. Never save these as the farmer's pin.
export const districtCenters = {
  'Bangalore Urban': [12.97, 77.59], 'Bangalore Rural': [13.25, 77.71],
  Mysore: [12.3, 76.64], Hubli: [15.36, 75.12], Dharwad: [15.46, 75.01],
  Mangalore: [12.91, 74.86], Belgaum: [15.85, 74.5], Gulbarga: [17.33, 76.83],
  Bidar: [17.91, 77.52], Raichur: [16.21, 77.35], Koppal: [15.35, 76.15],
  Bellary: [15.14, 76.92], Chitradurga: [14.23, 76.4], Davangere: [14.46, 75.92],
  Shimoga: [13.93, 75.57], Tumkur: [13.34, 77.1], Kolar: [13.14, 78.13],
  Mandya: [12.52, 76.9],
}

export function parseCoordinates(text) {
  const parts = text.split(',').map(part => part.trim())
  if (parts.length !== 2 || !parts.every(part => /^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(part))) return null
  const point = { lat: Number(parts[0]), lng: Number(parts[1]) }
  return validPoint(point) ? point : null
}

export function samePoint(a, b) {
  return a?.lat === b?.lat && a?.lng === b?.lng
}

export function validPoint(point) {
  return Number.isFinite(point?.lat) && Math.abs(point.lat) <= 85.051129 &&
    Number.isFinite(point?.lng) && Math.abs(point.lng) <= 180
}

export function project({ lat, lng }, zoom) {
  const size = 256 * 2 ** zoom
  return {
    x: (lng + 180) / 360 * size,
    y: (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * size,
  }
}

export function unproject(x, y, zoom) {
  const size = 256 * 2 ** zoom
  const limit = n => Math.min(size, Math.max(0, n))
  return {
    lat: +((180 / Math.PI) * Math.atan(Math.sinh(Math.PI * (1 - 2 * limit(y) / size)))).toFixed(6),
    lng: +(360 * limit(x) / size - 180).toFixed(6),
  }
}
