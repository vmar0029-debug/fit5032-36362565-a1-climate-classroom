<script setup>
import { computed, ref } from 'vue'
import { useAuth, ROLES } from '@/composables/useAuth'
import { useLibrary } from '@/composables/useLibrary'
import { useRatings } from '@/composables/useRatings'
import { avatarTone, initials, topicColour } from '@/services/display'

const { currentUser, allUsers, can, setRole } = useAuth()
const { state: libraryState, resources, removeResource } = useLibrary()
const { aggregate, state: ratingState } = useRatings()

const roles = Object.values(ROLES)
const notice = ref(null)
const confirming = ref(null)
const search = ref('')

const contributions = computed(() => libraryState.contributions)

/** Headline numbers across the whole platform. */
const metrics = computed(() => {
  const rated = resources.value.map((r) => aggregate(r.id)).filter((a) => a.count > 0)
  const average = rated.length
    ? Math.round((rated.reduce((sum, a) => sum + a.average, 0) / rated.length) * 10) / 10
    : 0

  return {
    accounts: allUsers.value.length,
    coordinators: allUsers.value.filter((u) => u.role === 'coordinator').length,
    resources: resources.value.length,
    contributed: contributions.value.length,
    ratings: ratingState.seed.length + ratingState.own.length,
    average
  }
})

const filteredUsers = computed(() => {
  const needle = search.value.trim().toLowerCase()
  if (!needle) return allUsers.value
  return allUsers.value.filter((u) =>
    `${u.name} ${u.email} ${u.role}`.toLowerCase().includes(needle)
  )
})

function changeRole(user, event) {
  const next = event.target.value
  const ok = setRole(user.id, next)
  notice.value = ok
    ? { tone: 'ok', text: `${user.name} is now a ${ROLES[next].label.toLowerCase()}.` }
    : { tone: 'bad', text: 'That role could not be changed. You cannot change your own role.' }
  if (!ok) event.target.value = user.role
}

function remove(item) {
  if (!can('resource.manage')) return
  removeResource(item.id)
  confirming.value = null
  notice.value = { tone: 'ok', text: `Removed "${item.title}" from the library.` }
}

function formatDate(value) {
  return new Date(value).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })
}
</script>

<template>
  <div class="page">
    <header class="hero">
      <div class="shell hero__inner">
        <div>
          <span class="badge badge--alert">
            <span class="badge__dot" aria-hidden="true"></span>
            Coordinator only
          </span>
          <h1 class="hero__title">Manage</h1>
        </div>

        <div class="hero__you panel">
          <span class="avatar" :class="`avatar--${avatarTone(currentUser.id)}`" aria-hidden="true">
            {{ initials(currentUser.name) }}
          </span>
          <span class="hero__whoami">
            <strong>{{ currentUser.name }}</strong>
            <span class="mono hero__email">{{ currentUser.email }}</span>
          </span>
        </div>
      </div>
    </header>

    <div class="shell body">
      <Transition name="slide">
        <p v-if="notice" class="notice" :class="`notice--${notice.tone}`" role="status">
          {{ notice.text }}
          <button class="notice__close" type="button" aria-label="Dismiss" @click="notice = null">
            &times;
          </button>
        </p>
      </Transition>

      <section class="metrics" aria-label="Platform totals">
        <div class="metric" style="--metric-accent: var(--sky)">
          <span class="metric__value">{{ metrics.accounts }}</span>
          <span class="metric__label">accounts</span>
        </div>
        <div class="metric" style="--metric-accent: var(--ember)">
          <span class="metric__value">{{ metrics.coordinators }}</span>
          <span class="metric__label">coordinators</span>
        </div>
        <div class="metric" style="--metric-accent: var(--moss)">
          <span class="metric__value">{{ metrics.resources }}</span>
          <span class="metric__label">resources</span>
        </div>
        <div class="metric" style="--metric-accent: var(--topic-energy)">
          <span class="metric__value">{{ metrics.ratings }}</span>
          <span class="metric__label">ratings</span>
        </div>
      </section>

      <section class="block">
        <div class="section-head">
          <h2>Accounts</h2>
          <span class="section-head__note mono">
            {{ filteredUsers.length }} of {{ metrics.accounts }}
          </span>
        </div>

        <div class="panel panel--raised">
          <div class="toolbar">
            <label class="visually-hidden" for="user-search">Search accounts</label>
            <input
              id="user-search"
              v-model="search"
              type="search"
              class="toolbar__search"
              placeholder="Search by name, email or role"
            />
          </div>

          <ul class="people">
            <li v-for="user in filteredUsers" :key="user.id" class="person">
              <span
                class="avatar"
                :class="`avatar--${avatarTone(user.id)}`"
                aria-hidden="true"
              >{{ initials(user.name) }}</span>

              <span class="person__id">
                <strong class="person__name">
                  {{ user.name }}
                  <span v-if="user.id === currentUser.id" class="badge person__self">you</span>
                </strong>
                <span class="mono person__email">{{ user.email }}</span>
              </span>

              <span class="person__joined mono">Joined {{ formatDate(user.createdAt) }}</span>

              <span
                class="badge person__role"
                :class="user.role === 'coordinator' ? 'badge--alert' : 'badge--info'"
              >{{ ROLES[user.role].label }}</span>

              <span class="person__control">
                <label class="visually-hidden" :for="`role-${user.id}`">
                  Role for {{ user.name }}
                </label>
                <select
                  :id="`role-${user.id}`"
                  :value="user.role"
                  :disabled="user.id === currentUser.id"
                  @change="changeRole(user, $event)"
                >
                  <option v-for="option in roles" :key="option.id" :value="option.id">
                    {{ option.label }}
                  </option>
                </select>
              </span>
            </li>
          </ul>

          <p v-if="filteredUsers.length === 0" class="empty">No accounts match that search.</p>
        </div>
      </section>

      <section class="block">
        <div class="section-head">
          <h2>Contributed resources</h2>
          <span class="section-head__note mono">{{ metrics.contributed }}</span>
        </div>

        <div v-if="contributions.length" class="cards">
          <article v-for="item in contributions" :key="item.id" class="entry panel">
            <span
              class="entry__accent"
              :style="{ background: topicColour(item.topic) }"
              aria-hidden="true"
            ></span>

            <div class="entry__body">
              <p class="entry__topic mono" :style="{ color: topicColour(item.topic) }">
                {{ item.topic }}
              </p>
              <h3 class="entry__title">
                <RouterLink :to="`/resource/${item.id}`">{{ item.title }}</RouterLink>
              </h3>
              <p class="entry__meta mono">
                {{ item.contributor }} &middot; Year {{ item.level }} &middot;
                {{ aggregate(item.id).count }} ratings
              </p>
            </div>

            <div class="entry__actions">
              <template v-if="confirming === item.id">
                <span class="entry__ask mono">Remove?</span>
                <button class="btn entry__btn" type="button" @click="remove(item)">Yes</button>
                <button
                  class="btn btn--quiet entry__btn"
                  type="button"
                  @click="confirming = null"
                >Cancel</button>
              </template>
              <button
                v-else
                class="btn btn--quiet entry__btn"
                type="button"
                @click="confirming = item.id"
              >Remove</button>
            </div>
          </article>
        </div>

        <div v-else class="panel empty-state">
          <p>Nothing contributed yet.</p>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.page {
  padding-bottom: 3rem;
}

/* ------------------------------------------------------------------ hero -- */

.hero {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--ember) 6%, var(--card)) 0%,
    var(--card) 100%
  );
  border-bottom: 1px solid var(--line);
  padding: 2.25rem 0 2rem;
  margin-bottom: 2rem;
}

.hero__inner {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  justify-content: space-between;
}

.hero__title {
  margin: 0.75rem 0 0.5rem;
  font-size: clamp(2rem, 5vw, 2.75rem);
}

.hero__lede {
  margin: 0;
  color: var(--ink-soft);
  max-width: 52ch;
}

.hero__you {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  align-self: flex-start;
}

.hero__whoami {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.hero__email {
  font-size: 0.66rem;
  color: var(--ink-faint);
  text-transform: none;
  letter-spacing: 0;
}

/* --------------------------------------------------------------- notices -- */

.notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  border-left: 3px solid var(--moss);
  background: var(--card);
  border-radius: var(--radius);
  padding: 0.7rem 0.9rem;
  margin: 0 0 1.5rem;
  box-shadow: var(--shadow-sm);
}

.notice--bad {
  border-left-color: var(--ember);
  background: var(--warn-bg);
}

.notice__close {
  border: 0;
  background: none;
  font-size: 1.2rem;
  line-height: 1;
  color: var(--ink-faint);
  cursor: pointer;
  padding: 0 0.2rem;
}

.slide-enter-active,
.slide-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.slide-enter-from,
.slide-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

/* --------------------------------------------------------------- content -- */

.block {
  margin-top: 2.5rem;
}

.toolbar {
  padding: 0.9rem 1rem;
  border-bottom: 1px solid var(--line);
}

.toolbar__search {
  max-width: 22rem;
}

.people {
  list-style: none;
  margin: 0;
  padding: 0;
}

.person {
  display: grid;
  grid-template-columns: auto 1fr;
  grid-template-areas:
    "avatar id"
    "meta   meta"
    "role   role"
    "control control";
  align-items: center;
  gap: 0.5rem 0.85rem;
  padding: 0.9rem 1rem;
  transition: background 0.15s ease;
}

.person:hover {
  background: color-mix(in srgb, var(--paper) 60%, white);
}

.person + .person {
  border-top: 1px solid var(--line);
}

.person .avatar { grid-area: avatar; }
.person__id { grid-area: id; display: flex; flex-direction: column; line-height: 1.3; min-width: 0; }
.person__joined { grid-area: meta; font-size: 0.62rem; color: var(--ink-faint); }
.person__role { grid-area: role; justify-self: start; }
.person__control { grid-area: control; }

.person__name {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.98rem;
}

.person__self {
  font-size: 0.55rem;
  padding: 0.1rem 0.4rem;
}

.person__email {
  font-size: 0.68rem;
  color: var(--ink-faint);
  text-transform: none;
  letter-spacing: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}

.person__control select {
  width: 100%;
  font-size: 0.88rem;
  padding: 0.4rem 0.6rem;
}

.empty {
  padding: 1.5rem 1rem;
  text-align: center;
  color: var(--ink-faint);
  font-style: italic;
  margin: 0;
}

/* --------------------------------------------------- contributed entries -- */

.cards {
  display: grid;
  gap: 0.85rem;
  grid-template-columns: 1fr;
}

.entry {
  display: flex;
  align-items: stretch;
  overflow: hidden;
  transition: box-shadow 0.15s ease, transform 0.15s ease;
}

.entry:hover {
  box-shadow: var(--shadow);
  transform: translateY(-1px);
}

.entry__accent {
  width: 4px;
  flex: 0 0 auto;
}

.entry__body {
  flex: 1 1 auto;
  padding: 0.9rem 1rem;
  min-width: 0;
}

.entry__topic {
  font-size: 0.62rem;
  margin: 0 0 0.3rem;
}

.entry__title {
  font-size: 1rem;
  margin: 0 0 0.3rem;
}

.entry__title a {
  color: var(--ink);
  text-decoration: none;
}

.entry__title a:hover {
  color: var(--sky);
}

.entry__meta {
  margin: 0;
  font-size: 0.62rem;
  color: var(--ink-faint);
}

.entry__actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.9rem 1rem 0.9rem 0;
  flex-wrap: wrap;
}

.entry__ask {
  font-size: 0.62rem;
  color: var(--ink-faint);
}

.entry__btn {
  padding: 0.3rem 0.7rem;
  font-size: 0.76rem;
}

.empty-state {
  padding: 2rem 1.25rem;
  text-align: center;
  color: var(--ink-soft);
}

.empty-state p:last-child {
  margin: 0;
  font-size: 0.9rem;
  color: var(--ink-faint);
}

/* ----------------------------------------------------------- breakpoints -- */

@media (min-width: 576px) {
  .person {
    grid-template-columns: auto 1fr auto;
    grid-template-areas:
      "avatar id      role"
      "avatar meta    control";
    row-gap: 0.35rem;
  }
  .person__role { justify-self: end; }
  .person__control { justify-self: end; }
  .person__control select { width: auto; min-width: 11rem; }
}

@media (min-width: 768px) {
  .hero__inner {
    flex-direction: row;
    align-items: flex-start;
  }
}

@media (min-width: 992px) {
  .person {
    grid-template-columns: auto minmax(0, 1.6fr) minmax(0, 1fr) auto auto;
    grid-template-areas: "avatar id meta role control";
    align-items: center;
    gap: 1rem;
  }
  .person__joined { justify-self: start; }
  .cards { grid-template-columns: repeat(2, 1fr); }
}

@media (min-width: 1400px) {
  .cards { grid-template-columns: repeat(3, 1fr); }
}
</style>
