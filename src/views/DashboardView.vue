<script setup>
import { computed, ref } from 'vue'
import StarRating from '@/components/StarRating.vue'
import { useAuth } from '@/composables/useAuth'
import { useLibrary } from '@/composables/useLibrary'
import { useRatings } from '@/composables/useRatings'
import { avatarTone, initials } from '@/services/display'
import { useTrips } from '@/composables/useTrips'
import { TRAVEL_MODES, formatDistance } from '@/services/geo'

const { currentUser, role, can } = useAuth()
const { contributionsBy, findById } = useLibrary()
const { ratingsBy } = useRatings()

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

const mine = computed(() => contributionsBy(currentUser.value.id))

const myRatings = computed(() =>
  ratingsBy(currentUser.value.id)
    .map((r) => ({ ...r, resource: findById(r.resourceId) }))
    .filter((r) => r.resource)
)
</script>

<template>
  <div class="page shell">
    <header class="greeting">
      <span
        class="avatar avatar--large"
        :class="`avatar--${avatarTone(currentUser.id)}`"
        aria-hidden="true"
      >{{ initials(currentUser.name) }}</span>
      <div>
        <span class="badge badge--info">{{ role.label }}</span>
        <h1>Welcome back, {{ currentUser.name }}</h1>
      </div>
    </header>

    <div class="metrics metrics--three">
      <div class="metric" style="--metric-accent: var(--moss)">
        <span class="metric__value">{{ mine.length }}</span>
        <span class="metric__label">resources shared</span>
      </div>
      <div class="metric" style="--metric-accent: var(--ember)">
        <span class="metric__value">{{ myRatings.length }}</span>
        <span class="metric__label">resources rated</span>
      </div>
      <div class="metric" style="--metric-accent: var(--sky)">
        <span class="metric__value">{{ upcoming }}</span>
        <span class="metric__label">upcoming trips</span>
      </div>
    </div>

    <section v-if="can('trip.plan')" class="block" aria-labelledby="trips-title">
      <div class="block__head">
        <h2 id="trips-title">My planned trips</h2>
        <RouterLink to="/venues" class="block__link">Plan a new trip</RouterLink>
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

    <section class="block">
      <h2>What you have shared</h2>
      <ul v-if="mine.length" class="list">
        <li v-for="item in mine" :key="item.id" class="row">
          <RouterLink :to="`/resource/${item.id}`" class="row__title">{{ item.title }}</RouterLink>
          <span class="row__meta mono">{{ item.topic }} &middot; Year {{ item.level }}</span>
        </li>
      </ul>
      <p v-else class="empty">Nothing yet.</p>
    </section>

    <section class="block">
      <h2>What you have rated</h2>
      <ul v-if="myRatings.length" class="list">
        <li v-for="item in myRatings" :key="item.id" class="row">
          <RouterLink :to="`/resource/${item.resourceId}`" class="row__title">
            {{ item.resource.title }}
          </RouterLink>
          <StarRating :model-value="item.score" readonly size="small" />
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
.trip--past { border-left-color: var(--line-strong); opacity: 0.75; }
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
