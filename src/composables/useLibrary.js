import { computed, reactive, readonly } from 'vue'
import { load, save } from '@/services/storage'
import { sanitiseText } from '@/services/security'

/**
 * The library store, moved out of App.vue in version 2.
 *
 * Because the state lives at module scope, every component that calls
 * useLibrary() reads the same reactive object, so the catalogue is fetched
 * once per visit no matter how many pages use it.
 */
const CONTRIBUTIONS_KEY = 'cc:contributions'

const state = reactive({
  status: 'idle', // idle | loading | ready | error
  error: '',
  seed: [],
  contributions: load(CONTRIBUTIONS_KEY, []),
  filters: {
    query: '',
    topic: 'All topics',
    sort: 'title'
  }
})

async function loadResources() {
  if (state.status === 'loading' || state.status === 'ready') return
  state.status = 'loading'
  state.error = ''
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/resources.json`)
    if (!response.ok) {
      throw new Error(`The library did not respond (status ${response.status}).`)
    }
    state.seed = await response.json()
    state.status = 'ready'
  } catch (err) {
    state.error = err.message
    state.status = 'error'
  }
}

function retry() {
  state.status = 'idle'
  return loadResources()
}

const resources = computed(() => [...state.contributions, ...state.seed])

const topics = computed(() => [
  'All topics',
  ...new Set(resources.value.map((r) => r.topic))
])

const visible = computed(() => {
  const needle = state.filters.query.trim().toLowerCase()

  const matched = resources.value.filter((item) => {
    if (state.filters.topic !== 'All topics' && item.topic !== state.filters.topic) return false
    if (!needle) return true
    return `${item.title} ${item.summary} ${item.topic}`.toLowerCase().includes(needle)
  })

  if (state.filters.sort === 'shortest') return [...matched].sort((a, b) => a.minutes - b.minutes)
  if (state.filters.sort === 'level') return [...matched].sort((a, b) => a.level - b.level)
  return [...matched].sort((a, b) => a.title.localeCompare(b.title))
})

const stats = computed(() => {
  const list = resources.value
  if (list.length === 0) return { count: 0, topics: 0, minutes: 0 }
  return {
    count: list.length,
    topics: new Set(list.map((r) => r.topic)).size,
    minutes: Math.round(list.reduce((sum, r) => sum + r.minutes, 0) / list.length)
  }
})

function findById(id) {
  return resources.value.find((item) => String(item.id) === String(id)) || null
}

/**
 * Every string is sanitised on the way in rather than on the way out, so a
 * script tag never reaches storage in the first place (BR C.4).
 */
function addResource(record, author) {
  const clean = {
    id: `res-${crypto.randomUUID()}`,
    title: sanitiseText(record.title, 90),
    summary: sanitiseText(record.summary, 300),
    topic: sanitiseText(record.topic, 40),
    level: Number(record.level),
    minutes: Number(record.minutes),
    contributor: sanitiseText(author?.name || 'Anonymous', 60),
    contributorId: author?.id || null,
    createdAt: new Date().toISOString()
  }
  state.contributions = [clean, ...state.contributions]
  save(CONTRIBUTIONS_KEY, state.contributions)
  return clean
}

/** Coordinator only. The permission itself is checked by the caller. */
function removeResource(id) {
  state.contributions = state.contributions.filter((item) => item.id !== id)
  save(CONTRIBUTIONS_KEY, state.contributions)
}

function contributionsBy(userId) {
  return state.contributions.filter((item) => item.contributorId === userId)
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
    loadResources,
    retry,
    findById,
    addResource,
    removeResource,
    contributionsBy,
    setFilter,
    clearFilters
  }
}
