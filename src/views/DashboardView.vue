<script setup>
import { computed, ref } from 'vue'
import StarRating from '@/components/StarRating.vue'
import ResourceCard from '@/components/ResourceCard.vue'
import { useSaves } from '@/composables/useSaves'
import { useAuth } from '@/composables/useAuth'
import { useLibrary } from '@/composables/useLibrary'
import { useRatings } from '@/composables/useRatings'
import { avatarTone, initials } from '@/services/display'
import { useTrips } from '@/composables/useTrips'
import { TRAVEL_MODES, formatDistance } from '@/services/geo'

const { currentUser, role, can, setTopics } = useAuth()
const { contributionsBy, findById, resources } = useLibrary()
const { ratingsBy, aggregate, removeRating } = useRatings()

/* People manage their own ratings here: edit opens the resource page with the
   form filled in, delete asks for a second click. */
const confirmRating = ref('')
const ratingError = ref('')
async function deleteRating(item) {
  if (confirmRating.value !== item.id) {
    confirmRating.value = item.id
    return
  }
  confirmRating.value = ''
  ratingError.value = ''
  try {
    await removeRating(item.id)
  } catch (err) {
    ratingError.value = `Could not delete: ${err.message}`
  }
}
const { mySaves, toggleSave, state: saveState } = useSaves()

/* ------------------------------------------------------- email alerts -- */

const allTopics = computed(() => [...new Set(resources.value.map((r) => r.topic))].sort())
const alertTopics = computed(() => currentUser.value?.topics || [])
const alertStatus = ref('') // '', 'saving', 'saved', or an error message

async function toggleAlert(topic) {
  const next = alertTopics.value.includes(topic)
    ? alertTopics.value.filter((t) => t !== topic)
    : [...alertTopics.value, topic]
  alertStatus.value = 'saving'
  try {
    await setTopics(next)
    alertStatus.value = 'saved'
  } catch (err) {
    alertStatus.value = `Could not save: ${err.message}`
  }
}

/** Learners get their own "My learning" screen; the copy changes with it. */
const isLearner = computed(() => role.value?.id === 'learner')
const isCoordinator = computed(() => can('admin.view'))
const metricClass = computed(() => {
  const n = ['resource.create', 'resource.save', 'resource.rate', 'trip.plan'].filter((p) => can(p)).length
  return n === 2 ? 'metrics--two' : n === 3 ? 'metrics--three' : ''
})
const tripWord = computed(() => (isLearner.value ? 'visits' : 'trips'))

const { myTrips, state: tripState, deleteTrip } = useTrips()
const today = new Date().toISOString().slice(0, 10)
const upcoming = computed(() => myTrips.value.filter((t) => t.tripDate && t.tripDate >= today).length)
const modeLabel = (id) => TRAVEL_MODES.find((m) => m.id === id)?.label || id

function tripDateLabel(value) {
  if (!value) return 'No date set'
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
}

const confirmTrip = ref('')
const tripError = ref('')
async function removeTrip(trip) {
  if (confirmTrip.value !== trip.id) {
    confirmTrip.value = trip.id
    return
  }
  confirmTrip.value = ''
  tripError.value = ''
  try {
    await deleteTrip(trip.id)
  } catch (err) {
    tripError.value = `Could not delete: ${err.message}`
  }
}

const mine = computed(() => contributionsBy(currentUser.value?.id))

/* Saved resources. A save can outlive its resource if a coordinator removed
   it before the clean up reached this list, so those are skipped. */
const saved = computed(() =>
  mySaves.value
    .map((s) => ({ ...s, resource: findById(s.resourceId) }))
    .filter((s) => s.resource)
)

const unsaveError = ref('')
async function unsave(item) {
  unsaveError.value = ''
  try {
    await toggleSave(item.resourceId, currentUser.value.id)
  } catch (err) {
    unsaveError.value = `Could not remove: ${err.message}`
  }
}

/**
 * Recommendations for learners: activities on the topics they have saved or
 * rated, that they have not already saved or rated, best rated first. With
 * no history yet, it falls back to the best rated activities overall.
 */
const recommended = computed(() => {
  const seen = new Set([
    ...saved.value.map((s) => String(s.resourceId)),
    ...myRatings.value.map((r) => String(r.resourceId))
  ])
  const liked = new Set([
    ...saved.value.map((s) => s.resource.topic),
    ...myRatings.value.filter((r) => r.score >= 3).map((r) => r.resource.topic)
  ])
  const pool = resources.value.filter((r) => !seen.has(String(r.id)))
  const onTopic = liked.size ? pool.filter((r) => liked.has(r.topic)) : []
  const ranked = (list) =>
    [...list].sort((a, b) => aggregate(b.id).average - aggregate(a.id).average)
  return [...ranked(onTopic), ...ranked(pool.filter((r) => !onTopic.includes(r)))].slice(0, 3)
})

const recommendNote = computed(() =>
  saved.value.length || myRatings.value.length
    ? 'Based on the topics you have saved and rated.'
    : 'Our best rated activities. Save or rate a few and these will follow your interests.'
)

const myRatings = computed(() =>
  ratingsBy(currentUser.value?.id)
    .map((r) => ({ ...r, resource: findById(r.resourceId) }))
    .filter((r) => r.resource)
)
</script>

<template>
  <div v-if="currentUser" class="page shell">
    <header class="greeting">
      <span
        class="avatar avatar--large"
        :class="`avatar--${avatarTone(currentUser.id)}`"
        aria-hidden="true"
      >{{ initials(currentUser.name) }}</span>
      <div>
        <span class="badge badge--info">{{ role.label }}</span>
        <h1>{{ isLearner ? 'My learning' : `Welcome back, ${currentUser.name}` }}</h1>
        <p v-if="isLearner" class="greeting__intro">Welcome back, {{ currentUser.name }}.</p>
      </div>
    </header>

    <div class="metrics" :class="metricClass">
      <div v-if="can('resource.create')" class="metric" style="--metric-accent: var(--moss)">
        <span class="metric__value">{{ mine.length }}</span>
        <span class="metric__label">resources shared</span>
      </div>
      <div v-if="can('resource.save')" class="metric" style="--metric-accent: var(--topic-energy)">
        <span class="metric__value">{{ saved.length }}</span>
        <span class="metric__label">saved for later</span>
      </div>
      <div v-if="can('resource.rate')" class="metric" style="--metric-accent: var(--ember)">
        <span class="metric__value">{{ myRatings.length }}</span>
        <span class="metric__label">resources rated</span>
      </div>
      <div v-if="can('trip.plan')" class="metric" style="--metric-accent: var(--sky)">
        <span class="metric__value">{{ upcoming }}</span>
        <span class="metric__label">upcoming {{ tripWord }}</span>
      </div>
    </div>

    <div v-if="isCoordinator" class="block">
      <RouterLink to="/admin" class="btn admin-link">Open Admin</RouterLink>
    </div>

    <section v-if="can('topics.subscribe')" class="block" aria-labelledby="alerts-title">
      <h2 id="alerts-title">Email alerts</h2>
      <p class="block__note">
        Pick the topics you care about. When a new activity is added on one of them, we email
        {{ currentUser.email }}.
      </p>
      <fieldset class="alerts">
        <legend class="visually-hidden">Topics to get email alerts for</legend>
        <label
          v-for="topic in allTopics"
          :key="topic"
          class="alert-chip"
          :class="{ 'alert-chip--on': alertTopics.includes(topic) }"
        >
          <input
            type="checkbox"
            :checked="alertTopics.includes(topic)"
            :disabled="alertStatus === 'saving'"
            @change="toggleAlert(topic)"
          />
          {{ topic }}
        </label>
      </fieldset>
      <p class="alerts__status mono" role="status">
        <template v-if="alertStatus === 'saving'">Saving...</template>
        <template v-else-if="alertStatus === 'saved'">
          Saved. {{ alertTopics.length ? `Alerts on for ${alertTopics.join(', ')}.` : 'All alerts are off.' }}
        </template>
        <template v-else-if="alertStatus">{{ alertStatus }}</template>
        <template v-else-if="alertTopics.length">Alerts on for {{ alertTopics.join(', ') }}.</template>
        <template v-else>No alerts yet.</template>
      </p>
    </section>

    <section v-if="can('resource.save')" class="block" aria-labelledby="saved-title">
      <div class="block__head">
        <h2 id="saved-title">Saved for later</h2>
        <RouterLink to="/" class="block__link">Browse the library</RouterLink>
      </div>
      <p v-if="unsaveError" class="trip-error" role="alert">{{ unsaveError }}</p>
      <p v-if="saveState.status === 'loading'" class="empty">Loading your saved list...</p>
      <ul v-else-if="saved.length" class="list">
        <li v-for="item in saved" :key="item.id" class="row">
          <span class="row__main">
            <RouterLink :to="`/resource/${item.resourceId}`" class="row__title">{{ item.resource.title }}</RouterLink>
            <span class="row__meta mono">{{ item.resource.topic }} &middot; Year {{ item.resource.level }} &middot; {{ item.resource.minutes }} min</span>
          </span>
          <button
            type="button"
            class="btn btn--quiet row__btn"
            :aria-label="`Remove ${item.resource.title} from saved`"
            @click="unsave(item)"
          >
            Remove
          </button>
        </li>
      </ul>
      <p v-else class="empty">
        Nothing saved yet. Open any activity and press "Save for later".
      </p>
    </section>

    <section v-if="isLearner && recommended.length" class="block" aria-labelledby="rec-title">
      <h2 id="rec-title">Recommended for you</h2>
      <p class="block__note">{{ recommendNote }}</p>
      <div class="rec-grid">
        <ResourceCard v-for="item in recommended" :key="item.id" :resource="item" />
      </div>
    </section>

    <section v-if="can('trip.plan')" class="block" aria-labelledby="trips-title">
      <div class="block__head">
        <h2 id="trips-title">My planned {{ tripWord }}</h2>
        <RouterLink to="/venues" class="block__link">Plan a new {{ isLearner ? 'visit' : 'trip' }}</RouterLink>
      </div>
      <p v-if="tripError" class="trip-error" role="alert">{{ tripError }}</p>
      <p v-if="tripState.mineStatus === 'loading'" class="empty">Loading your trips...</p>
      <ul v-else-if="myTrips.length" class="trips">
        <li
          v-for="trip in myTrips"
          :key="trip.id"
          class="trip"
          :class="{ 'trip--past': trip.tripDate && trip.tripDate < today }"
        >
          <div class="trip__main">
            <span class="trip__date mono">
              {{ tripDateLabel(trip.tripDate) }}
              <template v-if="trip.tripDate && trip.tripDate < today"> &middot; past</template>
            </span>
            <span class="trip__venue">{{ trip.venueName }}</span>
            <span class="trip__meta">
              {{ modeLabel(trip.mode) }} &middot; {{ formatDistance(trip.distanceKm) }} &middot; about {{ trip.durationMin }} min
              from {{ trip.origin.label }}
            </span>
            <span v-if="trip.note" class="trip__note">{{ trip.note }}</span>
          </div>
          <div class="trip__actions">
            <RouterLink :to="{ name: 'venues', query: { trip: trip.id } }" class="btn btn--quiet trip__btn">
              Open route
            </RouterLink>
            <button
              type="button"
              class="btn btn--quiet trip__btn trip__delete"
              :aria-label="confirmTrip === trip.id ? `Confirm delete of trip to ${trip.venueName}` : `Delete trip to ${trip.venueName}`"
              @click="removeTrip(trip)"
            >
              {{ confirmTrip === trip.id ? 'Confirm delete' : 'Delete' }}
            </button>
          </div>
        </li>
      </ul>
      <p v-else class="empty">
        No trips yet. Find a venue on the <RouterLink to="/venues">Excursions</RouterLink> page, get directions, then save it.
      </p>
    </section>

    <section v-if="can('resource.create')" class="block">
      <h2>What you have shared</h2>
      <ul v-if="mine.length" class="list">
        <li v-for="item in mine" :key="item.id" class="row">
          <RouterLink :to="`/resource/${item.id}`" class="row__title">{{ item.title }}</RouterLink>
          <span class="row__meta mono">{{ item.topic }} &middot; Year {{ item.level }}</span>
        </li>
      </ul>
      <p v-else class="empty">Nothing yet.</p>
    </section>

    <section v-if="can('resource.rate')" class="block">
      <h2>What you have rated</h2>
      <p v-if="ratingError" class="trip-error" role="alert">{{ ratingError }}</p>
      <ul v-if="myRatings.length" class="list">
        <li v-for="item in myRatings" :key="item.id" class="row rated">
          <span class="row__main">
            <RouterLink :to="`/resource/${item.resourceId}`" class="row__title">
              {{ item.resource.title }}
            </RouterLink>
            <span v-if="item.comment" class="rated__comment">"{{ item.comment }}"</span>
          </span>
          <span class="rated__side">
            <StarRating :model-value="item.score" readonly size="small" />
            <RouterLink
              :to="{ path: `/resource/${item.resourceId}`, query: { edit: '1' } }"
              class="btn btn--quiet row__btn"
              :aria-label="`Edit your rating of ${item.resource.title}`"
            >Edit</RouterLink>
            <button
              type="button"
              class="btn btn--quiet row__btn trip__delete"
              :aria-label="confirmRating === item.id ? `Confirm deleting your rating of ${item.resource.title}` : `Delete your rating of ${item.resource.title}`"
              @click="deleteRating(item)"
            >
              {{ confirmRating === item.id ? 'Confirm delete' : 'Delete' }}
            </button>
          </span>
        </li>
      </ul>
      <p v-else class="empty">Nothing yet.</p>
    </section>
  </div>
</template>

<style scoped>
.page { padding-top: 2.5rem; }
.greeting {
  display: flex;
  align-items: flex-start;
  gap: 1rem;
  margin-bottom: 1.75rem;
}
.greeting h1 { margin: 0.6rem 0 0.4rem; }
.greeting .lede { margin: 0; }
.avatar--large { width: 3.25rem; height: 3.25rem; font-size: 1.1rem; }
.metrics { margin-bottom: 0.5rem; }
.block { margin-top: 2.25rem; }
.block h2 { font-size: 1.15rem; }
.list { list-style: none; padding: 0; margin: 0.75rem 0 0; }
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  border-top: 1px solid var(--line);
  padding: 0.7rem 0;
}
.row__title { color: var(--ink); text-decoration: none; font-weight: 700; }
.row__title:hover { color: var(--sky); }
.row__meta { font-size: 0.65rem; color: var(--ink-faint); }
.empty { color: var(--ink-faint); font-style: italic; }
.greeting__intro { margin: 0; color: var(--ink-soft); }
.block__note { color: var(--ink-soft); font-size: 0.92rem; margin: 0.2rem 0 0.9rem; }
.row__main { display: flex; flex-direction: column; gap: 0.1rem; min-width: 0; }
.row__btn { padding: 0.35rem 0.75rem; font-size: 0.8rem; }
.alerts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  border: 0;
  padding: 0;
  margin: 0;
}
.alert-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin: 0;
  padding: 0.4rem 0.85rem;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  background: var(--card);
  font-size: 0.88rem;
  cursor: pointer;
}
.alert-chip input { width: auto; margin: 0; accent-color: var(--sky); }
.alert-chip--on { border-color: var(--sky); background: color-mix(in srgb, var(--sky) 9%, white); color: var(--sky); font-weight: 700; }
.alert-chip:focus-within { outline: 2px solid var(--sky); outline-offset: 2px; }
.alerts__status { margin: 0.7rem 0 0; font-size: 0.66rem; color: var(--ink-faint); text-transform: none; letter-spacing: 0.02em; }
.rated__comment { font-size: 0.88rem; font-style: italic; color: var(--ink-soft); }
.rated__side { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; }
.row__btn { text-decoration: none; }
.rec-grid { display: grid; gap: 1rem; grid-template-columns: 1fr; }
.admin-link { text-decoration: none; }
@media (min-width: 768px) { .rec-grid { grid-template-columns: repeat(3, 1fr); } }
.block__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}
.block__link { color: var(--sky); font-weight: 700; font-size: 0.9rem; }
.trips { list-style: none; padding: 0; margin: 0.75rem 0 0; display: grid; gap: 0.6rem; }
.trip {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.75rem 1rem;
  padding: 0.9rem 1rem;
  background: var(--card);
  border: 1px solid var(--line);
  border-left: 3px solid var(--sky);
  border-radius: var(--radius);
}
.trip--past { border-left-color: var(--line-strong); background: var(--paper); }
/* Past trips are marked by colour and a label, not by fading, so their text keeps full contrast (WCAG 1.4.3). */
.trip__main { display: flex; flex-direction: column; gap: 0.15rem; min-width: 0; flex: 1 1 18rem; }
.trip__date { font-size: 0.62rem; color: var(--sky); }
.trip--past .trip__date { color: var(--ink-faint); }
.trip__venue { font-family: "Helvetica Neue", Arial, sans-serif; font-weight: 700; }
.trip__meta { font-size: 0.85rem; color: var(--ink-soft); }
.trip__note { font-size: 0.85rem; font-style: italic; color: var(--ink-soft); }
.trip__actions { display: flex; gap: 0.5rem; align-items: center; flex-wrap: wrap; }
.trip__btn { padding: 0.4rem 0.8rem; font-size: 0.8rem; text-decoration: none; }
.trip__delete { color: var(--ember); }
.trip-error { color: var(--ember); }
</style>
