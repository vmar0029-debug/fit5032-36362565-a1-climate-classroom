/**
 * Geo helpers for BR E.2.
 *
 * Talks to three Mapbox web services directly from the browser:
 *   Geocoding v6 forward   address text  -> coordinates (search box)
 *   Geocoding v6 reverse   coordinates   -> readable address (map clicks)
 *   Directions v5          two points    -> route line, distance, time, steps
 *
 * The token is a public "pk." token. It is designed to ship in the client,
 * and is restricted to this site's URLs in the Mapbox account, so it is read
 * from .env like the Firebase config rather than hidden in a Cloud Function.
 */

export const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN || ''

/** Melbourne CBD. Used as the map's starting view and to bias search results. */
export const MELBOURNE = { lat: -37.8136, lng: 144.9631 }

const API = 'https://api.mapbox.com'

export const TRAVEL_MODES = [
  { id: 'walking', label: 'Walk' },
  { id: 'cycling', label: 'Cycle' },
  { id: 'driving', label: 'Drive' }
]

/**
 * Great circle distance in kilometres (haversine formula).
 *
 * Used to sort and filter venues without a network call. It is straight line
 * distance, so it is always a little shorter than the road distance the
 * Directions API returns.
 */
export function distanceKm(a, b) {
  const R = 6371
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export function formatDistance(km) {
  if (km < 1) return `${Math.round(km * 1000)} m`
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`
}

export function formatDuration(seconds) {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${Math.max(minutes, 1)} min`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest ? `${hours} h ${rest} min` : `${hours} h`
}

function requireToken() {
  if (!MAPBOX_TOKEN) {
    throw new Error('Mapbox token missing. Add VITE_MAPBOX_TOKEN to .env and restart the dev server.')
  }
}

async function getJson(url, signal) {
  const response = await fetch(url, { signal })
  if (!response.ok) {
    if (response.status === 401) throw new Error('Mapbox rejected the token (401).')
    if (response.status === 429) throw new Error('Too many map requests. Wait a moment and try again.')
    throw new Error(`Map service error (${response.status}).`)
  }
  return response.json()
}

function toPlace(feature) {
  const [lng, lat] = feature.geometry.coordinates
  return {
    id: feature.id || feature.properties?.mapbox_id || `${lat},${lng}`,
    name: feature.properties?.name || '',
    address: feature.properties?.full_address || feature.properties?.place_formatted || '',
    lat,
    lng
  }
}

/**
 * Address search, limited to Australia and biased toward Melbourne so
 * "Brunswick" finds the suburb here before the one in Western Australia.
 */
export async function searchPlaces(text, { signal, near = MELBOURNE } = {}) {
  requireToken()
  const q = String(text || '').trim()
  if (q.length < 3) return []

  const params = new URLSearchParams({
    q,
    access_token: MAPBOX_TOKEN,
    country: 'au',
    proximity: `${near.lng},${near.lat}`,
    autocomplete: 'true',
    limit: '5',
    language: 'en'
  })
  const data = await getJson(`${API}/search/geocode/v6/forward?${params}`, signal)
  return (data.features || []).map(toPlace)
}

export async function reverseGeocode({ lat, lng }, { signal } = {}) {
  requireToken()
  const params = new URLSearchParams({
    longitude: String(lng),
    latitude: String(lat),
    access_token: MAPBOX_TOKEN,
    limit: '1',
    language: 'en'
  })
  const data = await getJson(`${API}/search/geocode/v6/reverse?${params}`, signal)
  const first = data.features?.[0]
  return first ? toPlace(first) : null
}

/**
 * Route between two points.
 *
 * Returns the GeoJSON line for the map plus the turn by turn steps as plain
 * text, so the same route can be read by someone who cannot see the map.
 */
export async function getDirections(from, to, mode = 'walking', { signal } = {}) {
  requireToken()
  if (!TRAVEL_MODES.some((m) => m.id === mode)) throw new Error(`Unknown travel mode: ${mode}`)

  const coords = `${from.lng},${from.lat};${to.lng},${to.lat}`
  const params = new URLSearchParams({
    access_token: MAPBOX_TOKEN,
    geometries: 'geojson',
    overview: 'full',
    steps: 'true',
    language: 'en'
  })
  const data = await getJson(`${API}/directions/v5/mapbox/${mode}/${coords}?${params}`, signal)

  if (data.code !== 'Ok' || !data.routes?.length) {
    throw new Error(data.message || 'No route found between those two places.')
  }

  const route = data.routes[0]
  return {
    mode,
    distanceKm: route.distance / 1000,
    durationSec: route.duration,
    geometry: route.geometry,
    steps: (route.legs?.[0]?.steps || []).map((step) => ({
      instruction: step.maneuver?.instruction || '',
      distanceKm: step.distance / 1000
    }))
  }
}

/** Browser geolocation wrapped in a promise, with errors people can act on. */
export function currentPosition() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('This browser cannot share your location. Search for an address instead.'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        const messages = {
          1: 'Location permission was declined. Search for an address instead.',
          2: 'Your location could not be found. Search for an address instead.',
          3: 'Finding your location took too long. Try again or search for an address.'
        }
        reject(new Error(messages[err.code] || 'Your location could not be found.'))
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    )
  })
}
