/**
 * The public, read only REST API (BR F.1), as a pure function.
 *
 * handleApi takes a plain request ({ method, path, query }) and a data
 * source, and returns { status, headers, body }. The Cloud Function in
 * index.js only adapts Express style req/res to this, so every route can be
 * unit tested with plain objects and no Firebase.
 *
 * What it shares is the same as what a guest can see in the app: resource
 * titles and topics (plus rating summaries), never the full lesson content,
 * which stays behind sign in. Venues are public places, so they are shared
 * in full.
 */

export const API_VERSION = '1.0'
const MAX_LIMIT = 100
const DEFAULT_LIMIT = 20

const ENDPOINTS = [
  { method: 'GET', path: '/api', description: 'This list of endpoints.' },
  { method: 'GET', path: '/api/resources', description: 'Resource titles with topic and rating summary.', params: ['topic', 'q', 'sort=newest|rating|title', 'limit (1 to 100)', 'offset'] },
  { method: 'GET', path: '/api/resources/{id}', description: 'One resource title with its rating summary.' },
  { method: 'GET', path: '/api/topics', description: 'Each topic with how many resources it has and their average rating.' },
  { method: 'GET', path: '/api/venues', description: 'Excursion venues around Melbourne.', params: ['type', 'topic', 'near=lat,lng', 'radius (km, needs near)', 'limit'] }
]

const BASE_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  // Read only public data, so any site may call it from the browser.
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'X-Content-Type-Options': 'nosniff'
}

function reply(status, body, extra = {}) {
  return { status, headers: { ...BASE_HEADERS, ...extra }, body }
}

/** Errors use one shape, so a client can always read error.message. */
function fail(status, code, message) {
  return reply(status, { error: { status, code, message } }, { 'Cache-Control': 'no-store' })
}

/** Five minutes in the Hosting CDN, one minute in the browser. */
const CACHE = { 'Cache-Control': 'public, max-age=60, s-maxage=300' }

function intParam(value, { min, max, fallback }) {
  if (value === undefined || value === '') return { value: fallback }
  const n = Number(value)
  if (!Number.isInteger(n) || n < min || n > max) return { error: `must be a whole number from ${min} to ${max}` }
  return { value: n }
}

function first(value) {
  return Array.isArray(value) ? value[0] : value
}

/** Same haversine formula as the Excursions page. */
export function distanceKm(a, b) {
  const R = 6371
  const toRad = (deg) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** Average and count per resource id, from a flat list of ratings. */
export function ratingSummaries(ratings) {
  const map = new Map()
  for (const r of ratings) {
    const id = String(r.resourceId)
    const score = Number(r.score)
    if (!Number.isFinite(score)) continue
    const entry = map.get(id) || { total: 0, count: 0 }
    entry.total += score
    entry.count += 1
    map.set(id, entry)
  }
  return map
}

function shapeResource(item, summaries, appUrl) {
  const s = summaries.get(String(item.id))
  return {
    id: String(item.id),
    title: item.title,
    topic: item.topic,
    createdAt: item.createdAt || null,
    rating: {
      average: s ? Math.round((s.total / s.count) * 10) / 10 : null,
      count: s ? s.count : 0
    },
    url: `${appUrl}/#/r/${encodeURIComponent(item.id)}`
  }
}

function sameText(a, b) {
  return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase()
}

/**
 * Routes one request. `source` provides titles(), ratings() and venues(),
 * each returning a promise of plain objects.
 */
export async function handleApi({ method, path, query = {} }, source, { appUrl = '' } = {}) {
  const base = String(appUrl).replace(/\/+$/, '')
  if (method === 'OPTIONS') return { status: 204, headers: { ...BASE_HEADERS, 'Access-Control-Max-Age': '86400' }, body: null }
  if (method !== 'GET' && method !== 'HEAD') return fail(405, 'method_not_allowed', 'This API is read only. Use GET.')

  // "/api/resources/" and "/api/resources" are the same route.
  const parts = String(path || '/').split('?')[0].split('/').filter(Boolean)
  if (parts[0] === 'api') parts.shift()
  const [section, id, extra] = parts.map((p) => decodeURIComponent(p))

  if (!section) {
    return reply(200, { name: 'Climate Classroom open data API', version: API_VERSION, endpoints: ENDPOINTS }, CACHE)
  }

  if (section === 'resources' && !extra) {
    const [titles, ratings] = await Promise.all([source.titles(), source.ratings()])
    const summaries = ratingSummaries(ratings)

    if (id) {
      const item = titles.find((t) => String(t.id) === id)
      if (!item) return fail(404, 'not_found', `No resource with id "${id}".`)
      return reply(200, { data: shapeResource(item, summaries, base) }, CACHE)
    }

    const limit = intParam(first(query.limit), { min: 1, max: MAX_LIMIT, fallback: DEFAULT_LIMIT })
    if (limit.error) return fail(400, 'bad_parameter', `limit ${limit.error}.`)
    const offset = intParam(first(query.offset), { min: 0, max: 100000, fallback: 0 })
    if (offset.error) return fail(400, 'bad_parameter', `offset ${offset.error}.`)
    const sort = first(query.sort) || 'newest'
    if (!['newest', 'rating', 'title'].includes(sort)) return fail(400, 'bad_parameter', 'sort must be newest, rating or title.')

    const topic = first(query.topic)
    const needle = String(first(query.q) || '').trim().toLowerCase().slice(0, 80)
    let list = titles
      .filter((t) => !topic || sameText(t.topic, topic))
      .filter((t) => !needle || `${t.title} ${t.topic}`.toLowerCase().includes(needle))
      .map((t) => shapeResource(t, summaries, base))

    if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title))
    else if (sort === 'rating') list.sort((a, b) => (b.rating.average ?? -1) - (a.rating.average ?? -1) || b.rating.count - a.rating.count)
    else list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))

    const total = list.length
    list = list.slice(offset.value, offset.value + limit.value)
    return reply(200, { total, count: list.length, limit: limit.value, offset: offset.value, data: list }, CACHE)
  }

  if (section === 'topics' && !id) {
    const [titles, ratings] = await Promise.all([source.titles(), source.ratings()])
    const summaries = ratingSummaries(ratings)
    const topics = new Map()
    for (const t of titles) {
      const entry = topics.get(t.topic) || { topic: t.topic, resources: 0, total: 0, count: 0 }
      entry.resources += 1
      const s = summaries.get(String(t.id))
      if (s) { entry.total += s.total; entry.count += s.count }
      topics.set(t.topic, entry)
    }
    const data = [...topics.values()]
      .map((e) => ({ topic: e.topic, resources: e.resources, ratings: e.count, averageRating: e.count ? Math.round((e.total / e.count) * 10) / 10 : null }))
      .sort((a, b) => b.resources - a.resources || a.topic.localeCompare(b.topic))
    return reply(200, { count: data.length, data }, CACHE)
  }

  if (section === 'venues' && !id) {
    const limit = intParam(first(query.limit), { min: 1, max: MAX_LIMIT, fallback: MAX_LIMIT })
    if (limit.error) return fail(400, 'bad_parameter', `limit ${limit.error}.`)

    let origin = null
    const near = first(query.near)
    if (near) {
      const [lat, lng] = String(near).split(',').map(Number)
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        return fail(400, 'bad_parameter', 'near must be "lat,lng", for example near=-37.81,144.96.')
      }
      origin = { lat, lng }
    }
    const radius = first(query.radius)
    let radiusKm = null
    if (radius !== undefined && radius !== '') {
      if (!origin) return fail(400, 'bad_parameter', 'radius needs near as well.')
      radiusKm = Number(radius)
      if (!Number.isFinite(radiusKm) || radiusKm <= 0 || radiusKm > 1000) return fail(400, 'bad_parameter', 'radius must be a number of km from 1 to 1000.')
    }

    const type = first(query.type)
    const topic = first(query.topic)
    let list = (await source.venues())
      .filter((v) => !type || sameText(v.type, type))
      .filter((v) => !topic || (Array.isArray(v.topics) && v.topics.some((t) => sameText(t, topic))))
      .map((v) => ({
        id: String(v.id),
        name: v.name,
        type: v.type,
        address: v.address,
        lat: v.lat,
        lng: v.lng,
        summary: v.summary || '',
        topics: Array.isArray(v.topics) ? v.topics : [],
        ...(origin ? { distanceKm: Math.round(distanceKm(origin, v) * 10) / 10 } : {})
      }))

    if (origin) {
      if (radiusKm) list = list.filter((v) => v.distanceKm <= radiusKm)
      list.sort((a, b) => a.distanceKm - b.distanceKm)
    } else {
      list.sort((a, b) => a.name.localeCompare(b.name))
    }
    const total = list.length
    list = list.slice(0, limit.value)
    return reply(200, { total, count: list.length, data: list }, CACHE)
  }

  return fail(404, 'not_found', 'No such endpoint. GET /api lists them all.')
}
