import { computed, reactive, readonly } from 'vue'
import { load, save } from '@/services/storage'
import { sanitiseText } from '@/services/security'

/**
 * Ratings (BR C.3).
 *
 * A rating is one to five stars plus an optional short comment. Each account
 * gets one rating per resource: submitting again replaces the earlier one
 * rather than stacking, so a single enthusiastic user cannot move the average
 * on their own.
 *
 * Seed ratings ship with the app so the aggregate is meaningful on a fresh
 * install. They are fetched from JSON like the catalogue itself, and user
 * ratings are merged on top.
 */
const RATINGS_KEY = 'cc:ratings'

const state = reactive({
  seed: [],
  own: load(RATINGS_KEY, []),
  loaded: false
})

async function loadRatings() {
  if (state.loaded) return
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/ratings.json`)
    if (response.ok) state.seed = await response.json()
  } catch {
    // Ratings are supporting data. If they fail to load the library still works,
    // so this is not surfaced as a page level error.
    state.seed = []
  }
  state.loaded = true
}

const all = computed(() => [...state.seed, ...state.own])

function forResource(resourceId) {
  return all.value.filter((r) => String(r.resourceId) === String(resourceId))
}

/** The aggregate shown on cards and on the detail page. */
function aggregate(resourceId) {
  const list = forResource(resourceId)
  if (list.length === 0) return { average: 0, count: 0, breakdown: [0, 0, 0, 0, 0] }

  const total = list.reduce((sum, r) => sum + r.score, 0)
  const breakdown = [1, 2, 3, 4, 5].map(
    (score) => list.filter((r) => r.score === score).length
  )

  return {
    average: Math.round((total / list.length) * 10) / 10,
    count: list.length,
    breakdown
  }
}

function ratingBy(resourceId, userId) {
  return (
    state.own.find(
      (r) => String(r.resourceId) === String(resourceId) && r.userId === userId
    ) || null
  )
}

/** One rating per user per resource: a second submission replaces the first. */
function rate({ resourceId, userId, userName, score, comment }) {
  const clamped = Math.min(5, Math.max(1, Math.round(Number(score))))
  const entry = {
    id: `rating-${crypto.randomUUID()}`,
    resourceId: String(resourceId),
    userId,
    userName: sanitiseText(userName, 60),
    score: clamped,
    comment: sanitiseText(comment, 300),
    createdAt: new Date().toISOString()
  }

  const others = state.own.filter(
    (r) => !(String(r.resourceId) === String(resourceId) && r.userId === userId)
  )
  state.own = [entry, ...others]
  save(RATINGS_KEY, state.own)
  return entry
}

const ratedCount = computed(() => state.own.length)

export function useRatings() {
  return {
    state: readonly(state),
    loadRatings,
    forResource,
    aggregate,
    ratingBy,
    rate,
    ratedCount
  }
}
