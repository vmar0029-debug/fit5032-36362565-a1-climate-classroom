<script setup>
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import VenueMap from '@/components/VenueMap.vue'
import PlaceSearch from '@/components/PlaceSearch.vue'
import { useLocations, VENUE_TYPES } from '@/composables/useLocations'
import { useLibrary } from '@/composables/useLibrary'
import { useAuth } from '@/composables/useAuth'
import { useTrips } from '@/composables/useTrips'
import {
  TRAVEL_MODES,
  currentPosition,
  distanceKm,
  formatDistance,
  formatDuration,
  getDirections,
  reverseGeocode
} from '@/services/geo'

/**
 * Excursion venue finder (BR E.2).
 *
 * Feature 1: find venues near a starting point. The start comes from the
 *   browser's location or an address search (Mapbox geocoding). Venues are
 *   sorted by distance and filtered by radius and type, and the list and the
 *   map stay in step.
 * Feature 2: directions. A walking, cycling or driving route from the start
 *   to the chosen venue (Mapbox Directions), drawn on the map and also written
 *   out as numbered steps.
 * Coordinators can also add venues by searching an address or clicking the
 *   map (reverse geocoding), stored in Firestore.
 */
const router = useRouter()
const currentRoute = useRoute()
const { state, venues, types, loadVenues, retry, addVenue, removeVenue } = useLocations()
const { resources, setFilter } = useLibrary()
const { can, currentUser, isAuthenticated } = useAuth()
const { state: tripState, saveTrip, findMine } = useTrips()

onMounted(loadVenues)

/* ------------------------------------------------------- starting point -- */

const origin = ref(null) // { lat, lng, label }
const locating = ref(false)
const originError = ref('')
const searchBox = ref(null)

async function useMyLocation() {
  locating.value = true
  originError.value = ''
  try {
    const point = await currentPosition()
    origin.value = { ...point, label: 'my location' }
    searchBox.value?.clear()
  } catch (err) {
    originError.value = err.message
  } finally {
    locating.value = false
  }
}

function setOriginFromSearch(place) {
  originError.value = ''
  origin.value = { lat: place.lat, lng: place.lng, label: place.address || place.name }
}

function clearOrigin() {
  origin.value = null
  searchBox.value?.clear()
}

/* -------------------------------------------------------------- filters -- */

const filters = reactive({ radius: 'any', type: 'all' })
const RADII = [
  { value: '5', label: 'Within 5 km' },
  { value: '10', label: 'Within 10 km' },
  { value: '25', label: 'Within 25 km' },
  { value: '50', label: 'Within 50 km' },
  { value: 'any', label: 'Any distance' }
]

/** Venues with distance attached, filtered and sorted. One source for list and map. */
const shown = computed(() => {
  const list = venues.value.map((v) => ({
    ...v,
    distance: origin.value ? distanceKm(origin.value, v) : null
  }))

  return list
    .filter((v) => filters.type === 'all' || v.type === filters.type)
    .filter((v) => filters.radius === 'any' || v.distance === null || v.distance <= Number(filters.radius))
    .sort((a, b) =>
      a.distance !== null && b.distance !== null ? a.distance - b.distance : a.name.localeCompare(b.name)
    )
})

/* ------------------------------------------------------------ selection -- */

const selectedId = ref('')
const selected = computed(() => shown.value.find((v) => v.id === selectedId.value) || null)

function select(id) {
  selectedId.value = id
  route.value = null
  routeError.value = ''
  nextTick(() => {
    if (window.matchMedia('(min-width: 992px)').matches) {
      // Side by side: keep the chosen venue visible in the scrolling list.
      document.getElementById(`venue-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    } else {
      // Stacked on a phone: the details sit below the list, so go to them.
      document.getElementById('venue-detail')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    }
  })
}

// If a filter hides the selected venue, drop the selection and its route.
watch(shown, (list) => {
  if (selectedId.value && !list.some((v) => v.id === selectedId.value)) {
    selectedId.value = ''
    route.value = null
  }
})

/** How many library resources share a topic with the venue. */
function matchingResources(venue) {
  const topics = new Set(venue.topics || [])
  return resources.value.filter((r) => topics.has(r.topic)).length
}

function browseTopic(topic) {
  setFilter('topic', topic)
  router.push('/')
}

/* ----------------------------------------------------------- directions -- */

const mode = ref('walking')
const route = ref(null)
const routing = ref(false)
const routeError = ref('')

async function directions() {
  if (!origin.value || !selected.value) return
  routing.value = true
  routeError.value = ''
  try {
    route.value = await getDirections(origin.value, selected.value, mode.value)
  } catch (err) {
    route.value = null
    routeError.value = err.message
  } finally {
    routing.value = false
  }
}

// Changing the mode with a route showing fetches the new one straight away.
watch(mode, () => { if (route.value) directions() })
watch(origin, () => { route.value = null })

function clearRoute() {
  route.value = null
}

/* ----------------------------------------------------------- save trip -- */

const canSave = computed(() => can('trip.plan'))
const today = new Date().toISOString().slice(0, 10)
const tripForm = reactive({ date: '', note: '' })
const tripSaving = ref(false)
const tripMessage = ref(null) // { tone, text }

// A new route is a new trip to save, so clear the last message.
watch(route, () => { tripMessage.value = null })

async function saveCurrentTrip() {
  if (tripForm.date && tripForm.date < today) {
    tripMessage.value = { tone: 'bad', text: 'Pick today or a later date, or leave the date empty.' }
    return
  }
  tripSaving.value = true
  try {
    await saveTrip(
      { venue: selected.value, origin: origin.value, route: route.value, tripDate: tripForm.date, note: tripForm.note },
      currentUser.value
    )
    tripMessage.value = { tone: 'ok', text: 'Trip saved. You can find it on your dashboard.' }
    tripForm.date = ''
    tripForm.note = ''
  } catch (err) {
    tripMessage.value = { tone: 'bad', text: `Could not save: ${err.message}` }
  } finally {
    tripSaving.value = false
  }
}

/**
 * Reopening a saved trip: the dashboard links here with ?trip=<id>. Once both
 * the venues and the person's trips have loaded, the start point, venue and
 * mode are restored and the route is fetched fresh, so it reflects today's
 * roads rather than a stored copy.
 */
const reopened = ref('')
watch(
  () => [currentRoute.query.trip, state.status, tripState.mineStatus],
  async ([id, venueStatus, tripStatus]) => {
    if (!id || reopened.value === id || venueStatus !== 'ready' || tripStatus !== 'ready') return
    reopened.value = id
    const trip = findMine(String(id))
    if (!trip) {
      originError.value = 'That saved trip could not be found.'
      return
    }
    filters.radius = 'any'
    filters.type = 'all'
    origin.value = { ...trip.origin }
    mode.value = trip.mode
    await nextTick()
    if (!shown.value.some((v) => v.id === trip.venueId)) {
      routeError.value = 'The venue for this trip has been removed.'
      return
    }
    select(trip.venueId)
    await nextTick()
    await directions()
  },
  { immediate: true }
)

/* ---------------------------------------------- coordinator: add venue -- */

const canManage = computed(() => can('resource.manage'))
const adding = ref(false)
const picking = ref(false)
const saving = ref(false)
const saveMessage = ref('')
const draft = reactive({ name: '', type: 'Environment park', address: '', summary: '', topics: [], lat: null, lng: null })
const draftErrors = reactive({})
const libraryTopics = computed(() => [...new Set(resources.value.map((r) => r.topic))].sort())
const mapRef = ref(null)

// The add form sits below the map, so bring the map into view when the
// coordinator chooses to place the venue by clicking it.
watch(picking, (on) => {
  if (on) mapRef.value?.$el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
})

const draftPoint = computed(() => (draft.lat !== null ? { lat: draft.lat, lng: draft.lng } : null))

function setDraftFromSearch(place) {
  draft.lat = place.lat
  draft.lng = place.lng
  draft.address = place.address
  if (!draft.name && place.name && !/^\d/.test(place.name)) draft.name = place.name
}

async function pickPoint(point) {
  draft.lat = point.lat
  draft.lng = point.lng
  picking.value = false
  try {
    const place = await reverseGeocode(point)
    if (place) draft.address = place.address || place.name
  } catch {
    // Keep the coordinates even if the address lookup fails.
  }
}

function validateDraft() {
  Object.keys(draftErrors).forEach((k) => delete draftErrors[k])
  if (draft.name.trim().length < 3) draftErrors.name = 'Give the venue a name of at least 3 characters.'
  if (draft.lat === null) draftErrors.place = 'Search for the address or click the map to place it.'
  if (draft.summary.trim().length < 10) draftErrors.summary = 'Add a short description, at least 10 characters.'
  return Object.keys(draftErrors).length === 0
}

async function saveVenue() {
  saveMessage.value = ''
  if (!validateDraft()) return
  saving.value = true
  try {
    const venue = await addVenue({ ...draft }, currentUser.value)
    saveMessage.value = `${venue.name} added.`
    Object.assign(draft, { name: '', address: '', summary: '', topics: [], lat: null, lng: null })
    adding.value = false
  } catch (err) {
    saveMessage.value = `Could not save: ${err.message}`
  } finally {
    saving.value = false
  }
}

async function deleteVenue(venue) {
  // A plain in page confirmation keeps the action deliberate without a modal.
  if (confirmId.value !== venue.id) {
    confirmId.value = venue.id
    return
  }
  confirmId.value = ''
  selectedId.value = ''
  await removeVenue(venue.id)
}
const confirmId = ref('')
</script>

<template>
  <div class="page shell">
    <header class="head">
      <span class="badge badge--info">
        <span class="badge__dot" aria-hidden="true"></span>
        Plan an excursion
      </span>
      <h1>Find a place to take your class</h1>
      <p class="lede">
        Set a starting point, see which venues are closest, then get directions on foot, by bike or by car.
      </p>
    </header>

    <section class="controls panel" aria-label="Starting point and filters">
      <div class="controls__start">
        <PlaceSearch
          ref="searchBox"
          label="Starting point"
          placeholder="Your school or an address"
          @pick="setOriginFromSearch"
        />
        <div class="controls__buttons">
          <button class="btn btn--quiet" type="button" :disabled="locating" @click="useMyLocation">
            {{ locating ? 'Finding you...' : 'Use my location' }}
          </button>
          <button v-if="origin" class="btn btn--quiet" type="button" @click="clearOrigin">Clear</button>
        </div>
        <p v-if="originError" class="err" role="alert">{{ originError }}</p>
        <p v-else-if="origin" class="mono origin-note">From: {{ origin.label }}</p>
      </div>

      <div>
        <label for="radius">Distance</label>
        <select id="radius" v-model="filters.radius" :disabled="!origin">
          <option v-for="r in RADII" :key="r.value" :value="r.value">{{ r.label }}</option>
        </select>
      </div>
      <div>
        <label for="vtype">Venue type</label>
        <select id="vtype" v-model="filters.type">
          <option value="all">All types</option>
          <option v-for="t in types" :key="t" :value="t">{{ t }}</option>
        </select>
      </div>
    </section>

    <p v-if="state.status === 'loading'" class="mono state">Loading venues...</p>

    <div v-else-if="state.status === 'error'" class="state state--error">
      <p><strong>Venues did not load.</strong> {{ state.error }}</p>
      <button class="btn" type="button" @click="retry">Try again</button>
    </div>

    <div v-else class="layout">
      <div class="side">
        <p class="mono count" aria-live="polite">
          {{ shown.length }} {{ shown.length === 1 ? 'venue' : 'venues' }}
          <template v-if="origin"> &middot; nearest first</template>
        </p>

        <ul v-if="shown.length" class="list" aria-label="Venues">
          <li v-for="venue in shown" :id="`venue-${venue.id}`" :key="venue.id">
            <button
              type="button"
              class="venue"
              :class="{ 'venue--on': venue.id === selectedId }"
              :aria-pressed="venue.id === selectedId"
              @click="select(venue.id)"
            >
              <span class="venue__top">
                <span class="venue__name">{{ venue.name }}</span>
                <span v-if="venue.distance !== null" class="venue__dist mono">{{ formatDistance(venue.distance) }}</span>
              </span>
              <span class="venue__meta">{{ venue.type }} &middot; {{ venue.address }}</span>
            </button>
          </li>
        </ul>
        <div v-else class="state state--empty">
          <p>No venues match. Try a larger distance or another type.</p>
        </div>
      </div>

      <div class="mapcol">
        <VenueMap
          ref="mapRef"
          class="map"
          :venues="shown"
          :origin="origin"
          :selected-id="selectedId"
          :route="route"
          :picking="picking"
          :draft="adding ? draftPoint : null"
          @select="select"
          @pick-point="pickPoint"
        />

        <section v-if="selected" id="venue-detail" class="detail panel panel--raised" aria-labelledby="detail-title">
          <div class="detail__head">
            <div>
              <span class="mono detail__type">{{ selected.type }}</span>
              <h2 id="detail-title">{{ selected.name }}</h2>
              <p class="detail__addr">{{ selected.address }}</p>
            </div>
            <span v-if="selected.distance !== null" class="badge">
              {{ formatDistance(selected.distance) }} away
            </span>
          </div>

          <p>{{ selected.summary }}</p>

          <div v-if="selected.topics?.length" class="detail__topics">
            <span class="mono">Pairs with {{ matchingResources(selected) }} library resources:</span>
            <button
              v-for="t in selected.topics"
              :key="t"
              type="button"
              class="btn btn--quiet topic-btn"
              @click="browseTopic(t)"
            >{{ t }}</button>
          </div>

          <div class="directions">
            <h3>Directions</h3>
            <p v-if="!origin" class="hint">Set a starting point above to get directions here.</p>

            <template v-else>
              <fieldset class="modes">
                <legend class="visually-hidden">Travel mode</legend>
                <label v-for="m in TRAVEL_MODES" :key="m.id" class="mode" :class="{ 'mode--on': mode === m.id }">
                  <input v-model="mode" type="radio" name="mode" :value="m.id" />
                  {{ m.label }}
                </label>
              </fieldset>

              <div class="directions__actions">
                <button class="btn" type="button" :disabled="routing" @click="directions">
                  {{ routing ? 'Finding a route...' : route ? 'Update route' : 'Get directions' }}
                </button>
                <button v-if="route" class="btn btn--quiet" type="button" @click="clearRoute">Clear route</button>
              </div>

              <p v-if="routeError" class="err" role="alert">{{ routeError }}</p>

              <div v-if="route" class="route" aria-live="polite">
                <div class="metrics metrics--two">
                  <div class="metric" style="--metric-accent: var(--sky)">
                    <span class="metric__value">{{ formatDistance(route.distanceKm) }}</span>
                    <span class="metric__label">{{ route.mode }} distance</span>
                  </div>
                  <div class="metric" style="--metric-accent: var(--moss)">
                    <span class="metric__value">{{ formatDuration(route.durationSec) }}</span>
                    <span class="metric__label">estimated time</span>
                  </div>
                </div>
                <ol class="steps">
                  <li v-for="(step, i) in route.steps" :key="i">
                    <span>{{ step.instruction }}</span>
                    <span v-if="step.distanceKm > 0" class="mono steps__dist">{{ formatDistance(step.distanceKm) }}</span>
                  </li>
                </ol>

                <form v-if="canSave" class="save" novalidate @submit.prevent="saveCurrentTrip">
                  <h4 class="save__title">Save this trip</h4>
                  <div class="save__grid">
                    <div>
                      <label for="trip-date">Trip date (optional)</label>
                      <input id="trip-date" v-model="tripForm.date" type="date" :min="today" />
                    </div>
                    <div>
                      <label for="trip-note">Note (optional)</label>
                      <input
                        id="trip-note"
                        v-model="tripForm.note"
                        type="text"
                        maxlength="120"
                        placeholder="e.g. Year 8 water unit"
                      />
                    </div>
                  </div>
                  <div class="save__actions">
                    <button class="btn" type="submit" :disabled="tripSaving">
                      {{ tripSaving ? 'Saving...' : 'Save trip' }}
                    </button>
                    <RouterLink v-if="tripMessage?.tone === 'ok'" to="/dashboard" class="save__link">
                      Go to my trips
                    </RouterLink>
                  </div>
                  <p
                    v-if="tripMessage"
                    class="save__msg"
                    :class="`save__msg--${tripMessage.tone}`"
                    role="status"
                  >{{ tripMessage.text }}</p>
                </form>

                <p v-else-if="!isAuthenticated" class="save save--guest">
                  <RouterLink :to="{ name: 'login', query: { redirect: '/venues' } }">Sign in</RouterLink>
                  to save this trip and find it again on your dashboard.
                </p>
              </div>
            </template>
          </div>

          <div v-if="canManage" class="detail__admin">
            <button class="btn btn--quiet danger" type="button" @click="deleteVenue(selected)">
              {{ confirmId === selected.id ? 'Click again to confirm removal' : 'Remove venue' }}
            </button>
          </div>
        </section>
      </div>
    </div>

    <section v-if="canManage" class="add panel" aria-labelledby="add-title">
      <div class="section-head">
        <h2 id="add-title">Add a venue</h2>
        <button class="btn btn--quiet" type="button" :aria-expanded="adding" @click="adding = !adding">
          {{ adding ? 'Cancel' : 'New venue' }}
        </button>
      </div>
      <p v-if="saveMessage" class="mono save-msg" role="status">{{ saveMessage }}</p>

      <form v-if="adding" class="add__form" novalidate @submit.prevent="saveVenue">
        <div class="add__place">
          <PlaceSearch label="Address" placeholder="Search for the venue's address" @pick="setDraftFromSearch" />
          <button class="btn btn--quiet" type="button" :aria-pressed="picking" @click="picking = !picking">
            {{ picking ? 'Click a spot on the map...' : 'Or click the map' }}
          </button>
          <p v-if="draft.lat !== null" class="mono origin-note">
            Placed at {{ draft.lat.toFixed(4) }}, {{ draft.lng.toFixed(4) }}<template v-if="draft.address"> &middot; {{ draft.address }}</template>
          </p>
          <p v-if="draftErrors.place" class="err">{{ draftErrors.place }}</p>
        </div>

        <div>
          <label for="vname">Name</label>
          <input id="vname" v-model="draft.name" type="text" maxlength="80" :aria-invalid="!!draftErrors.name" aria-describedby="vname-err" />
          <p id="vname-err" class="err">{{ draftErrors.name }}</p>
        </div>

        <div>
          <label for="vtype-new">Type</label>
          <select id="vtype-new" v-model="draft.type">
            <option v-for="t in VENUE_TYPES" :key="t" :value="t">{{ t }}</option>
          </select>
        </div>

        <div class="add__wide">
          <label for="vsum">Description</label>
          <textarea id="vsum" v-model="draft.summary" maxlength="240" :aria-invalid="!!draftErrors.summary" aria-describedby="vsum-err"></textarea>
          <p id="vsum-err" class="err">{{ draftErrors.summary }}</p>
        </div>

        <fieldset class="add__wide topics-pick">
          <legend>Related library topics</legend>
          <label v-for="t in libraryTopics" :key="t" class="check">
            <input v-model="draft.topics" type="checkbox" :value="t" /> {{ t }}
          </label>
        </fieldset>

        <div class="add__wide">
          <button class="btn" type="submit" :disabled="saving">{{ saving ? 'Saving...' : 'Save venue' }}</button>
        </div>
      </form>
    </section>
  </div>
</template>

<style scoped>
.page {
  padding-top: 2.25rem;
  padding-bottom: 2.5rem;
}

.head {
  margin-bottom: 1.5rem;
}

.head h1 {
  margin: 0.85rem 0 0.5rem;
}

.controls {
  display: grid;
  gap: 1rem;
  padding: 1.1rem;
  margin-bottom: 1.25rem;
  grid-template-columns: 1fr;
}

.controls__buttons {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.6rem;
  flex-wrap: wrap;
}

.origin-note {
  margin: 0.5rem 0 0;
  font-size: 0.66rem;
  color: var(--ink-soft);
  text-transform: none;
  letter-spacing: 0.02em;
}

.err {
  margin: 0.35rem 0 0;
  font-size: 0.85rem;
  color: var(--ember);
  min-height: 0;
}

.err:empty {
  display: none;
}

.layout {
  display: grid;
  gap: 1.25rem;
  grid-template-columns: 1fr;
}

.count {
  margin: 0 0 0.6rem;
  font-size: 0.66rem;
  color: var(--ink-faint);
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.venue {
  width: 100%;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.75rem 0.9rem;
  background: var(--card);
  border: 1px solid var(--line);
  border-left: 3px solid var(--moss);
  border-radius: var(--radius);
  cursor: pointer;
  font: inherit;
  color: inherit;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.venue:hover {
  border-color: var(--sky);
  box-shadow: var(--shadow-sm);
}

.venue--on {
  border-color: var(--ember);
  border-left-color: var(--ember);
  box-shadow: var(--shadow);
}

.venue__top {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
  align-items: baseline;
}

.venue__name {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-weight: 700;
  font-size: 0.95rem;
  line-height: 1.3;
}

.venue__dist {
  font-size: 0.66rem;
  color: var(--sky);
  white-space: nowrap;
}

.venue__meta {
  font-size: 0.82rem;
  color: var(--ink-soft);
  line-height: 1.35;
}

.map {
  height: 360px;
}

.detail {
  margin-top: 1rem;
  padding: 1.2rem;
  scroll-margin-top: 4.5rem;
}

.detail__head {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  align-items: flex-start;
}

.detail__type {
  font-size: 0.62rem;
  color: var(--moss);
}

.detail h2 {
  margin: 0.2rem 0 0.2rem;
}

.detail__addr {
  color: var(--ink-soft);
  font-size: 0.9rem;
  margin: 0 0 0.75rem;
}

.detail__topics {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  align-items: center;
  margin-bottom: 1rem;
}

.detail__topics .mono {
  font-size: 0.62rem;
  color: var(--ink-faint);
  width: 100%;
}

.topic-btn {
  padding: 0.3rem 0.7rem;
  font-size: 0.8rem;
}

.directions {
  border-top: 1px solid var(--line);
  padding-top: 1rem;
}

.directions h3 {
  font-size: 1.05rem;
}

.hint {
  color: var(--ink-faint);
  font-size: 0.9rem;
}

.modes {
  display: inline-flex;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  padding: 0;
  margin: 0 0 0.85rem;
  overflow: hidden;
}

.mode {
  margin: 0;
  padding: 0.45rem 0.9rem;
  font-size: 0.85rem;
  cursor: pointer;
  border-right: 1px solid var(--line-strong);
  position: relative;
}

.mode:last-child {
  border-right: 0;
}

.mode input {
  position: absolute;
  opacity: 0;
  width: 1px;
  height: 1px;
}

.mode--on {
  background: var(--ink);
  color: var(--paper);
}

.mode:focus-within {
  outline: 2px solid var(--sky);
  outline-offset: -2px;
}

.directions__actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.route {
  margin-top: 1rem;
}

.steps {
  margin: 1rem 0 0;
  padding-left: 1.4rem;
  max-height: 260px;
  overflow-y: auto;
  font-size: 0.92rem;
}

.steps li {
  padding: 0.3rem 0;
  border-bottom: 1px solid var(--line);
}

.steps__dist {
  margin-left: 0.5rem;
  font-size: 0.62rem;
  color: var(--ink-faint);
}

.save {
  margin-top: 1.25rem;
  padding: 1rem;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--paper);
}

.save__title {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.95rem;
  margin: 0 0 0.75rem;
}

.save__grid {
  display: grid;
  gap: 0.75rem;
  grid-template-columns: 1fr;
}

.save__actions {
  display: flex;
  align-items: center;
  gap: 1rem;
  margin-top: 0.85rem;
  flex-wrap: wrap;
}

.save__link {
  color: var(--sky);
  font-weight: 700;
}

.save__msg {
  margin: 0.6rem 0 0;
  font-size: 0.88rem;
}

.save__msg--ok { color: var(--moss); }
.save__msg--bad { color: var(--ember); }

.save--guest {
  font-size: 0.92rem;
  color: var(--ink-soft);
}

@media (min-width: 576px) {
  .save__grid { grid-template-columns: 1fr 2fr; }
}

.detail__admin {
  margin-top: 1rem;
  padding-top: 1rem;
  border-top: 1px solid var(--line);
}

.danger {
  color: var(--ember);
  border-color: color-mix(in srgb, var(--ember) 40%, transparent);
}

.add {
  margin-top: 2rem;
  padding: 1.2rem;
}

.save-msg {
  font-size: 0.7rem;
  color: var(--moss);
}

.add__form {
  display: grid;
  gap: 1rem;
  grid-template-columns: 1fr;
}

.add__place {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.add__place .btn {
  align-self: flex-start;
}

.topics-pick {
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 0.75rem 1rem;
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.25rem;
}

.topics-pick legend {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.9rem;
  padding: 0 0.3rem;
}

.check {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  margin: 0;
}

.check input {
  width: auto;
}

.state {
  background: var(--card);
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-lg);
  padding: 2rem 1.25rem;
  text-align: center;
  color: var(--ink-faint);
}

.state--error {
  border-style: solid;
  border-color: var(--ember);
  background: var(--warn-bg);
  color: var(--ink);
}

button:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

@media (min-width: 768px) {
  .page { padding-top: 3rem; }
  .controls { grid-template-columns: 2fr 1fr 1fr; align-items: start; }
  .add__form { grid-template-columns: 1fr 1fr; }
  .add__place, .add__wide { grid-column: span 2; }
  .map { height: 440px; }
}

@media (min-width: 992px) {
  .layout { grid-template-columns: minmax(280px, 340px) 1fr; align-items: start; }
  /* The list scrolls inside a box the same height as the map, so the map
     stays beside it without needing a sticky column. */
  .side { max-height: 520px; overflow-y: auto; padding-right: 0.25rem; }
  .map { height: 520px; }
  .detail { scroll-margin-top: 5rem; }
}
</style>
