import { computed, reactive, readonly } from 'vue'
import { collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { COLLECTIONS, db } from '@/services/firebase'
import { sanitiseText } from '@/services/security'

/**
 * Ratings (BR C.3), backed by Firestore.
 *
 * One rating per account per resource is enforced by the document id, which is
 * `${userId}_${resourceId}`. Writing again overwrites the same document rather
 * than adding a second one, so the constraint holds at the database level even
 * if someone bypasses the interface entirely. The Firestore rules check the id
 * matches the signed in user, so nobody can write a rating as someone else.
 */
const state = reactive({
  items: [],
  status: 'idle',
  error: ''
})

let unsubscribe = null

/** Ratings are for signed in people only (the rules refuse guests). */
function stop() {
  if (unsubscribe) unsubscribe()
  unsubscribe = null
  state.items = []
  state.status = 'idle'
}

function subscribe() {
  if (unsubscribe) return
  state.status = 'loading'

  unsubscribe = onSnapshot(
    collection(db, COLLECTIONS.ratings),
    (snapshot) => {
      state.items = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
      state.status = 'ready'
    },
    (error) => {
      // Ratings are supporting data. If they fail the library still works, so
      // this is recorded rather than shown as a page level failure.
      state.error = error.message
      state.status = 'error'
    }
  )
}

const all = computed(() => state.items)

function forResource(resourceId) {
  return state.items.filter((r) => String(r.resourceId) === String(resourceId))
}

/** The aggregate shown on cards, on the detail page and in the admin charts. */
function aggregate(resourceId) {
  const list = forResource(resourceId)
  if (list.length === 0) return { average: 0, count: 0, breakdown: [0, 0, 0, 0, 0] }

  const total = list.reduce((sum, r) => sum + r.score, 0)
  const breakdown = [1, 2, 3, 4, 5].map((score) => list.filter((r) => r.score === score).length)

  return {
    average: Math.round((total / list.length) * 10) / 10,
    count: list.length,
    breakdown
  }
}

function ratingBy(resourceId, userId) {
  return state.items.find((r) => r.id === `${userId}_${resourceId}`) || null
}

function ratingsBy(userId) {
  return state.items.filter((r) => r.userId === userId)
}

/**
 * Posts a rating, or updates the person's existing one. Editing keeps the
 * original date and adds editedAt, so readers can see it was changed.
 */
async function rate({ resourceId, userId, userName, score, comment, existing = null }) {
  const clamped = Math.min(5, Math.max(1, Math.round(Number(score))))
  const id = `${userId}_${resourceId}`

  const entry = {
    resourceId: String(resourceId),
    userId,
    userName: sanitiseText(userName, 60),
    score: clamped,
    comment: sanitiseText(comment, 300),
    createdAt: existing?.createdAt || serverTimestamp(),
    ...(existing ? { editedAt: serverTimestamp() } : {})
  }

  await setDoc(doc(db, COLLECTIONS.ratings, id), entry)
  return { id, ...entry }
}

async function removeRating(id) {
  await deleteDoc(doc(db, COLLECTIONS.ratings, id))
}

/** Platform wide figures, used by the admin dashboard charts. */
const summary = computed(() => {
  const list = state.items
  if (list.length === 0) return { count: 0, average: 0, distribution: [0, 0, 0, 0, 0] }

  const total = list.reduce((sum, r) => sum + r.score, 0)
  return {
    count: list.length,
    average: Math.round((total / list.length) * 10) / 10,
    distribution: [1, 2, 3, 4, 5].map((s) => list.filter((r) => r.score === s).length)
  }
})

export function useRatings() {
  return {
    state: readonly(state),
    all,
    loadRatings: subscribe,
    stopRatings: stop,
    forResource,
    aggregate,
    ratingBy,
    ratingsBy,
    rate,
    removeRating,
    summary
  }
}
