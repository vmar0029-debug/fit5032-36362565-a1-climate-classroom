<script setup>
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { MAPBOX_TOKEN, MELBOURNE } from '@/services/geo'

/**
 * Mapbox GL map for the venue finder (BR E.2).
 *
 * The component only draws. All the decisions (which venues are visible,
 * which one is selected, what the route is) live in the parent view, so the
 * map and the list beside it can never disagree.
 *
 * Markers are real <button> elements with labels rather than painted symbols,
 * so they can be reached with Tab and announced by a screen reader.
 */
const props = defineProps({
  venues: { type: Array, default: () => [] },
  origin: { type: Object, default: null },
  selectedId: { type: String, default: '' },
  route: { type: Object, default: null },
  picking: { type: Boolean, default: false },
  draft: { type: Object, default: null }
})
const emit = defineEmits(['select', 'pick-point'])

const el = ref(null)
const failed = ref('')
const map = shallowRef(null)
let mapboxgl = null
let loaded = false
const markers = new Map()
let originMarker = null
let draftMarker = null

onMounted(async () => {
  if (!MAPBOX_TOKEN) {
    failed.value = 'The map needs a Mapbox token. The list still works.'
    return
  }
  try {
    // Loaded on demand so the library only downloads on this page.
    const mod = await import('mapbox-gl')
    await import('mapbox-gl/dist/mapbox-gl.css')
    mapboxgl = mod.default
    mapboxgl.accessToken = MAPBOX_TOKEN

    map.value = new mapboxgl.Map({
      container: el.value,
      style: 'mapbox://styles/mapbox/light-v11',
      center: [MELBOURNE.lng, MELBOURNE.lat],
      zoom: 9.5,
      cooperativeGestures: true
    })
    map.value.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right')
    map.value.on('click', (e) => {
      if (props.picking) emit('pick-point', { lat: e.lngLat.lat, lng: e.lngLat.lng })
    })
    map.value.on('load', () => {
      loaded = true
      drawRoute()
    })

    drawMarkers()
    drawOrigin()
    fit()
  } catch (err) {
    failed.value = `The map could not start (${err.message}). The list still works.`
  }
})

onBeforeUnmount(() => {
  map.value?.remove()
})

function markerElement(venue) {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = 'pin'
  button.setAttribute('aria-label', `${venue.name}, ${venue.type}`)
  // Mapbox writes its own transform on the outer element to position it, so
  // the rotated pin shape lives on an inner span.
  const shape = document.createElement('span')
  shape.className = 'pin__shape'
  shape.setAttribute('aria-hidden', 'true')
  button.appendChild(shape)
  button.addEventListener('click', (e) => {
    e.stopPropagation()
    emit('select', venue.id)
  })
  return button
}

function drawMarkers() {
  if (!map.value) return
  const wanted = new Set(props.venues.map((v) => v.id))

  for (const [id, marker] of markers) {
    if (!wanted.has(id)) {
      marker.remove()
      markers.delete(id)
    }
  }

  for (const venue of props.venues) {
    let marker = markers.get(venue.id)
    if (!marker) {
      marker = new mapboxgl.Marker({ element: markerElement(venue), anchor: 'bottom' })
        .setLngLat([venue.lng, venue.lat])
        .addTo(map.value)
      // Mapbox adds role="img" to every marker element. Ours is a real
      // <button> (it toggles aria-pressed), so that role would hide it from
      // screen readers as a control (WCAG 4.1.2).
      marker.getElement().removeAttribute('role')
      markers.set(venue.id, marker)
    }
    const node = marker.getElement()
    const on = venue.id === props.selectedId
    node.classList.toggle('pin--on', on)
    node.setAttribute('aria-pressed', String(on))
  }
}

function drawOrigin() {
  if (!map.value) return
  originMarker?.remove()
  originMarker = null
  if (!props.origin) return
  const node = document.createElement('div')
  node.className = 'origin'
  node.setAttribute('role', 'img')
  node.setAttribute('aria-label', 'Your starting point')
  originMarker = new mapboxgl.Marker({ element: node }).setLngLat([props.origin.lng, props.origin.lat]).addTo(map.value)
}

function drawDraft() {
  if (!map.value) return
  draftMarker?.remove()
  draftMarker = null
  if (!props.draft) return
  draftMarker = new mapboxgl.Marker({ color: '#b84a2e' })
    .setLngLat([props.draft.lng, props.draft.lat])
    .addTo(map.value)
  map.value.easeTo({ center: [props.draft.lng, props.draft.lat], zoom: Math.max(map.value.getZoom(), 13) })
}

function drawRoute() {
  const m = map.value
  if (!m || !loaded) return
  const data = props.route?.geometry
    ? { type: 'Feature', geometry: props.route.geometry, properties: {} }
    : { type: 'FeatureCollection', features: [] }

  if (m.getSource('route')) {
    m.getSource('route').setData(data)
  } else {
    m.addSource('route', { type: 'geojson', data })
    m.addLayer({
      id: 'route-casing',
      type: 'line',
      source: 'route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': 8 }
    })
    m.addLayer({
      id: 'route',
      type: 'line',
      source: 'route',
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#1f6f8b', 'line-width': 4.5 }
    })
  }
}

/** Frames whatever matters most right now: the route, else origin plus venues. */
function fit() {
  const m = map.value
  if (!m) return
  const points = []
  if (props.route?.geometry) {
    points.push(...props.route.geometry.coordinates)
  } else {
    props.venues.forEach((v) => points.push([v.lng, v.lat]))
    if (props.origin) points.push([props.origin.lng, props.origin.lat])
  }
  if (!points.length) return
  if (points.length === 1) {
    m.easeTo({ center: points[0], zoom: 13 })
    return
  }
  const bounds = points.reduce(
    (b, p) => b.extend(p),
    new mapboxgl.LngLatBounds(points[0], points[0])
  )
  m.fitBounds(bounds, { padding: 56, maxZoom: 14, duration: 600 })
}

function focusVenue(id) {
  const venue = props.venues.find((v) => v.id === id)
  if (!map.value || !venue || props.route) return
  map.value.easeTo({ center: [venue.lng, venue.lat], zoom: Math.max(map.value.getZoom(), 12) })
}

watch(() => props.venues, () => { drawMarkers(); fit() })
watch(() => props.selectedId, (id) => { drawMarkers(); focusVenue(id) })
watch(() => props.origin, () => { drawOrigin(); fit() })
watch(() => props.route, () => { drawRoute(); fit() })
watch(() => props.draft, drawDraft)
watch(() => props.picking, (on) => {
  if (map.value) map.value.getCanvas().style.cursor = on ? 'crosshair' : ''
})
</script>

<template>
  <div class="venue-map">
    <div ref="el" class="venue-map__canvas" role="region" aria-label="Map of venues. The list beside it has the same information."></div>
    <p v-if="failed" class="venue-map__fail">{{ failed }}</p>
  </div>
</template>

<style scoped>
.venue-map {
  position: relative;
  height: 100%;
  min-height: 320px;
  border-radius: var(--radius-lg);
  overflow: hidden;
  border: 1px solid var(--line);
  background: #e8ece9;
}

.venue-map__canvas {
  position: absolute;
  inset: 0;
}

.venue-map__fail {
  position: absolute;
  inset: auto 1rem 1rem;
  margin: 0;
  padding: 0.75rem 1rem;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  font-size: 0.9rem;
}

/* Marker styles are global because Mapbox adds the elements outside Vue. */
:global(.pin) {
  width: 32px;
  height: 36px;
  padding: 0;
  border: 0;
  background: transparent;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  cursor: pointer;
}

:global(.pin__shape) {
  display: block;
  width: 22px;
  height: 22px;
  margin-top: 4px;
  border-radius: 50% 50% 50% 0;
  transform: rotate(-45deg);
  background: var(--moss);
  border: 2px solid #fff;
  box-shadow: 0 1px 4px rgba(20, 35, 43, 0.35);
  transition: background 0.15s ease, transform 0.15s ease;
}

:global(.pin--on) {
  z-index: 2;
}

:global(.pin--on .pin__shape) {
  background: var(--ember);
  transform: rotate(-45deg) scale(1.25);
}

:global(.pin:focus-visible) {
  outline: 3px solid var(--sky);
  outline-offset: 2px;
}

:global(.origin) {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--sky);
  border: 3px solid #fff;
  box-shadow: 0 0 0 4px rgba(31, 111, 139, 0.25);
}
</style>
