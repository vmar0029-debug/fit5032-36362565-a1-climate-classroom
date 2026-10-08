import { computed, reactive, readonly } from 'vue'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp
} from 'firebase/firestore'
import { COLLECTIONS, db } from '@/services/firebase'
import { sanitiseText } from '@/services/security'

/**
 * Venues for excursions (BR E.2), backed by the Firestore "locations"
 * collection. Same pattern as useLibrary: module level state and one live
 * listener, so a venue a coordinator adds appears for everyone straight away.
 */
const state = reactive({
  status: 'idle', // idle | loading | ready | error
  error: '',
  items: []
})

let unsubscribe = null

function subscribe() {
  if (unsubscribe) return
  state.status = 'loading'
  state.error = ''

  unsubscribe = onSnapshot(
    collection(db, COLLECTIONS.locations),
    (snapshot) => {
      state.items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
      state.status = 'ready'
    },
    (error) => {
      state.error = error.message
      state.status = 'error'
    }
  )
}

function retry() {
  if (unsubscribe) unsubscribe()
  unsubscribe = null
  subscribe()
}

const venues = computed(() => state.items)
const types = computed(() => [...new Set(state.items.map((v) => v.type))].sort())

export const VENUE_TYPES = ['Environment park', 'Garden', 'Museum', 'Farm', 'Wildlife', 'University', 'Other']

/**
 * Coordinator only. The Firestore rules check the role and the shape of the
 * document again, because this function can be called from dev tools.
 */
async function addVenue(record, author) {
  const lat = Number(record.lat)
  const lng = Number(record.lng)
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('Pick a place on the map first.')

  const payload = {
    name: sanitiseText(record.name, 80),
    type: VENUE_TYPES.includes(record.type) ? record.type : 'Other',
    address: sanitiseText(record.address, 160),
    summary: sanitiseText(record.summary, 240),
    topics: (record.topics || []).map((t) => sanitiseText(t, 40)).slice(0, 5),
    lat,
    lng,
    addedBy: author?.id || null,
    createdAt: serverTimestamp()
  }
  const written = await addDoc(collection(db, COLLECTIONS.locations), payload)
  return { id: written.id, ...payload }
}

async function removeVenue(id) {
  await deleteDoc(doc(db, COLLECTIONS.locations, id))
}

export function useLocations() {
  return {
    state: readonly(state),
    venues,
    types,
    loadVenues: subscribe,
    retry,
    addVenue,
    removeVenue
  }
}
