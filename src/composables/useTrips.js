import { computed, reactive, readonly } from 'vue'
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  where
} from 'firebase/firestore'
import { COLLECTIONS, db } from '@/services/firebase'
import { sanitiseText } from '@/services/security'
import { TRAVEL_MODES } from '@/services/geo'

/**
 * Saved excursion trips (builds on BR E.2).
 *
 * A trip is a venue, a starting point and a travel mode an educator wants to
 * come back to, with an optional date and note. It is private to its owner:
 * the Firestore rules let only the owner read it, plus coordinators who need
 * the full picture of upcoming excursions.
 *
 * Two listeners, used by different pages:
 *   mine  every signed in user, filtered to their own trips by userId
 *   all   coordinators only, for the admin table
 * The "mine" query filters on userId because Firestore rules are not filters:
 * a query that could return someone else's trip is refused outright.
 */
const state = reactive({
  mine: [],
  all: [],
  mineStatus: 'idle', // idle | loading | ready | error
  allStatus: 'idle',
  error: ''
})

let mineFor = null
let unsubscribeMine = null
let unsubscribeAll = null

const toTrip = (d) => ({ id: d.id, ...d.data() })

/** Upcoming trips first (soonest at the top), then undated, then past ones. */
function byDate(a, b) {
  const today = new Date().toISOString().slice(0, 10)
  const rank = (t) => (!t.tripDate ? 1 : t.tripDate >= today ? 0 : 2)
  if (rank(a) !== rank(b)) return rank(a) - rank(b)
  if (rank(a) === 0) return a.tripDate.localeCompare(b.tripDate)
  if (rank(a) === 2) return b.tripDate.localeCompare(a.tripDate)
  return a.venueName.localeCompare(b.venueName)
}

function watchMine(userId) {
  if (!userId) return stopMine()
  if (mineFor === userId && unsubscribeMine) return
  stopMine()
  mineFor = userId
  state.mineStatus = 'loading'
  unsubscribeMine = onSnapshot(
    query(collection(db, COLLECTIONS.trips), where('userId', '==', userId)),
    (snapshot) => {
      state.mine = snapshot.docs.map(toTrip).sort(byDate)
      state.mineStatus = 'ready'
    },
    (error) => {
      state.error = error.message
      state.mineStatus = 'error'
    }
  )
}

function stopMine() {
  if (unsubscribeMine) unsubscribeMine()
  unsubscribeMine = null
  mineFor = null
  state.mine = []
  state.mineStatus = 'idle'
}

/** Coordinator only. The rules refuse this listener for anyone else. */
function watchAll() {
  if (unsubscribeAll) return
  state.allStatus = 'loading'
  unsubscribeAll = onSnapshot(
    collection(db, COLLECTIONS.trips),
    (snapshot) => {
      state.all = snapshot.docs.map(toTrip).sort(byDate)
      state.allStatus = 'ready'
    },
    (error) => {
      state.error = error.message
      state.allStatus = 'error'
    }
  )
}

async function saveTrip({ venue, origin, route, tripDate, note }, user) {
  if (!user) throw new Error('Sign in to save trips.')
  if (!venue || !origin || !route) throw new Error('Get directions first, then save the trip.')
  if (tripDate && !/^\d{4}-\d{2}-\d{2}$/.test(tripDate)) throw new Error('That date is not valid.')
  if (!TRAVEL_MODES.some((m) => m.id === route.mode)) throw new Error('Unknown travel mode.')

  const payload = {
    userId: user.id,
    userName: sanitiseText(user.name, 60),
    venueId: String(venue.id),
    venueName: sanitiseText(venue.name, 80),
    venueAddress: sanitiseText(venue.address, 160),
    origin: {
      lat: Number(origin.lat),
      lng: Number(origin.lng),
      label: sanitiseText(origin.label, 160)
    },
    mode: route.mode,
    distanceKm: Math.round(route.distanceKm * 10) / 10,
    durationMin: Math.max(1, Math.round(route.durationSec / 60)),
    tripDate: tripDate || '',
    note: sanitiseText(note, 120),
    createdAt: serverTimestamp()
  }
  const written = await addDoc(collection(db, COLLECTIONS.trips), payload)
  return { id: written.id, ...payload }
}

async function deleteTrip(id) {
  await deleteDoc(doc(db, COLLECTIONS.trips, id))
}

const myTrips = computed(() => state.mine)
const allTrips = computed(() => state.all)

function findMine(id) {
  return state.mine.find((t) => t.id === id) || null
}

export function useTrips() {
  return {
    state: readonly(state),
    myTrips,
    allTrips,
    watchMine,
    stopMine,
    watchAll,
    saveTrip,
    deleteTrip,
    findMine
  }
}
