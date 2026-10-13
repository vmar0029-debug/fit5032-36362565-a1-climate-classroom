import { computed, reactive, readonly } from 'vue'
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  getDocs,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch
} from 'firebase/firestore'
import { COLLECTIONS, db } from '@/services/firebase'
import { sanitiseText } from '@/services/security'

/**
 * The resource library, backed by Firestore.
 *
 * State lives at module scope so every component that calls useLibrary() reads
 * the same reactive object, and the collection is subscribed to once per visit
 * rather than once per page.
 *
 * The subscription is a live listener, not a one off read: a resource added by
 * another person appears without a refresh, which is what makes the shared
 * library feel shared.
 */
const state = reactive({
  status: 'idle', // idle | loading | ready | error
  // 'full' for signed in people (the resources collection), 'titles' for
  // guests (the publicTitles collection: title and topic only).
  mode: 'titles',
  error: '',
  items: [],
  filters: {
    query: '',
    topic: 'All topics',
    sort: 'title'
  }
})

let unsubscribe = null

/**
 * Guests may only see titles, and the Firestore rules refuse them the
 * resources collection, so they read publicTitles instead: a copy holding
 * just the title and topic, kept in sync by a Cloud Function. Signing in or
 * out swaps the subscription.
 */
function subscribe(mode = state.mode) {
  if (unsubscribe && mode === state.mode) return
  if (unsubscribe) unsubscribe()
  state.mode = mode
  state.status = 'loading'
  state.error = ''
  state.items = []

  const source = mode === 'full' ? COLLECTIONS.resources : COLLECTIONS.publicTitles
  const q = query(collection(db, source), orderBy('createdAt', 'desc'))

  unsubscribe = onSnapshot(
    q,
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
  state.status = 'idle'
  subscribe(state.mode)
}

/** True while showing the guest view (titles only). */
const isPreview = computed(() => state.mode !== 'full')

const resources = computed(() => state.items)

const topics = computed(() => ['All topics', ...new Set(state.items.map((r) => r.topic))])

const visible = computed(() => {
  const needle = state.filters.query.trim().toLowerCase()

  const matched = state.items.filter((item) => {
    if (state.filters.topic !== 'All topics' && item.topic !== state.filters.topic) return false
    if (!needle) return true
    return `${item.title} ${item.summary || ''} ${item.topic}`.toLowerCase().includes(needle)
  })

  if (state.filters.sort === 'shortest') return [...matched].sort((a, b) => a.minutes - b.minutes)
  if (state.filters.sort === 'level') return [...matched].sort((a, b) => a.level - b.level)
  return [...matched].sort((a, b) => a.title.localeCompare(b.title))
})

const stats = computed(() => {
  const list = state.items
  if (list.length === 0) return { count: 0, topics: 0, minutes: 0 }
  return {
    count: list.length,
    topics: new Set(list.map((r) => r.topic)).size,
    minutes: Math.round(list.reduce((sum, r) => sum + (Number(r.minutes) || 0), 0) / list.length)
  }
})

function findById(id) {
  return state.items.find((item) => String(item.id) === String(id)) || null
}

/**
 * Strings are cleaned before they are written, not when they are displayed, so
 * a dangerous value never reaches the database (BR C.4). The Firestore rules
 * repeat the length and range checks, because the client cannot be trusted.
 */
async function addResource(record, author) {
  const payload = {
    title: sanitiseText(record.title, 90),
    summary: sanitiseText(record.summary, 300),
    topic: sanitiseText(record.topic, 40),
    level: Number(record.level),
    minutes: Number(record.minutes),
    contributor: sanitiseText(author?.name || 'Anonymous', 60),
    contributorId: author?.id || null,
    createdAt: serverTimestamp()
  }
  // Discussion questions are optional (the Gemini helper suggests them, the
  // educator keeps, edits or removes them). At most three, short, cleaned.
  const questions = (Array.isArray(record.questions) ? record.questions : [])
    .map((q) => sanitiseText(q, 140))
    .filter((q) => q.length >= 8)
    .slice(0, 3)
  if (questions.length) payload.questions = questions

  const written = await addDoc(collection(db, COLLECTIONS.resources), payload)
  return { id: written.id, ...payload }
}

async function updateResource(id, changes) {
  await updateDoc(doc(db, COLLECTIONS.resources, id), changes)
}

/**
 * Coordinator only. The Firestore rules enforce that server side.
 *
 * Removing a resource also removes everything that points at it: its ratings
 * and any saved bookmarks. Done in one batch, so either all of it goes or none
 * of it does, and no rating is left behind for a resource that no longer
 * exists (which would skew the admin charts).
 */
async function removeResource(id) {
  const key = String(id)
  const [ratings, saves] = await Promise.all([
    getDocs(query(collection(db, COLLECTIONS.ratings), where('resourceId', '==', key))),
    getDocs(query(collection(db, COLLECTIONS.saves), where('resourceId', '==', key)))
  ])

  const batch = writeBatch(db)
  ratings.forEach((d) => batch.delete(d.ref))
  saves.forEach((d) => batch.delete(d.ref))
  batch.delete(doc(db, COLLECTIONS.resources, key))
  await batch.commit()

  return { ratings: ratings.size, saves: saves.size }
}

function contributionsBy(userId) {
  return state.items.filter((item) => item.contributorId === userId)
}

function setFilter(key, value) {
  state.filters[key] = value
}

function clearFilters() {
  state.filters.query = ''
  state.filters.topic = 'All topics'
  state.filters.sort = 'title'
}

export function useLibrary() {
  return {
    state: readonly(state),
    filters: state.filters,
    resources,
    topics,
    visible,
    stats,
    loadResources: subscribe,
    isPreview,
    retry,
    findById,
    addResource,
    updateResource,
    removeResource,
    contributionsBy,
    setFilter,
    clearFilters
  }
}
