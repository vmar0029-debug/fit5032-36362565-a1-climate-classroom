<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import ResourceCard from './components/ResourceCard.vue'
import ContributeForm from './components/ContributeForm.vue'

const resources = ref([])
const status = ref('loading') // loading | ready | error
const error = ref('')

const filters = reactive({
  query: '',
  topic: 'All topics',
  sort: 'title'
})

/** The catalogue is fetched from a JSON file rather than hardcoded in the app. */
async function loadResources() {
  status.value = 'loading'
  error.value = ''
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}data/resources.json`)
    if (!response.ok) throw new Error(`The library did not respond (status ${response.status}).`)
    resources.value = await response.json()
    status.value = 'ready'
  } catch (err) {
    error.value = err.message
    status.value = 'error'
  }
}

onMounted(loadResources)

const topics = computed(() => ['All topics', ...new Set(resources.value.map((r) => r.topic))])

const visible = computed(() => {
  const needle = filters.query.trim().toLowerCase()

  const matched = resources.value.filter((item) => {
    if (filters.topic !== 'All topics' && item.topic !== filters.topic) return false
    if (!needle) return true
    return `${item.title} ${item.summary} ${item.topic}`.toLowerCase().includes(needle)
  })

  if (filters.sort === 'shortest') return [...matched].sort((a, b) => a.minutes - b.minutes)
  if (filters.sort === 'level') return [...matched].sort((a, b) => a.level - b.level)
  return [...matched].sort((a, b) => a.title.localeCompare(b.title))
})

const stats = computed(() => {
  if (resources.value.length === 0) return { count: 0, topics: 0, minutes: 0 }
  return {
    count: resources.value.length,
    topics: new Set(resources.value.map((r) => r.topic)).size,
    minutes: Math.round(
      resources.value.reduce((sum, r) => sum + r.minutes, 0) / resources.value.length
    )
  }
})

function addResource(record) {
  resources.value = [{ id: Date.now(), ...record }, ...resources.value]
}

function clearFilters() {
  filters.query = ''
  filters.topic = 'All topics'
  filters.sort = 'title'
}
</script>

<template>
  <header class="masthead">
    <div class="shell masthead__inner">
      <span class="brand">Climate Classroom</span>
      <span class="brand__sub mono">Teaching resources, shared</span>
    </div>
  </header>

  <main class="shell page">
    <section class="intro">
      <h1>Find something you can teach this week</h1>
      <p class="lede">
        A shared library of climate literacy activities. Every entry says what learners do,
        what year level it suits, and how long it takes.
      </p>
    </section>

    <section v-if="status === 'ready'" class="stats">
      <div class="stat">
        <span class="stat__value">{{ stats.count }}</span>
        <span class="stat__label mono">resources</span>
      </div>
      <div class="stat">
        <span class="stat__value">{{ stats.topics }}</span>
        <span class="stat__label mono">topics</span>
      </div>
      <div class="stat">
        <span class="stat__value">{{ stats.minutes }}</span>
        <span class="stat__label mono">average minutes</span>
      </div>
    </section>

    <section v-if="status === 'ready'" class="filters" aria-label="Filter the library">
      <div class="filters__grid">
        <div>
          <label for="q">Search</label>
          <input id="q" v-model="filters.query" type="search" placeholder="Try water or energy" />
        </div>
        <div>
          <label for="t">Topic</label>
          <select id="t" v-model="filters.topic">
            <option v-for="topic in topics" :key="topic" :value="topic">{{ topic }}</option>
          </select>
        </div>
        <div>
          <label for="s">Order by</label>
          <select id="s" v-model="filters.sort">
            <option value="title">Title, A to Z</option>
            <option value="shortest">Shortest first</option>
            <option value="level">Year level</option>
          </select>
        </div>
      </div>
      <p class="filters__count mono" aria-live="polite">
        Showing {{ visible.length }} of {{ resources.length }}
      </p>
    </section>

    <p v-if="status === 'loading'" class="mono state">Loading the library...</p>

    <div v-else-if="status === 'error'" class="state state--error">
      <p><strong>The library did not load.</strong> {{ error }}</p>
      <button class="btn" type="button" @click="loadResources">Try again</button>
    </div>

    <template v-else>
      <div v-if="visible.length" class="grid">
        <ResourceCard v-for="item in visible" :key="item.id" :resource="item" />
      </div>

      <div v-else class="state state--empty">
        <p>Nothing matches those filters yet.</p>
        <button class="btn btn--quiet" type="button" @click="clearFilters">Clear filters</button>
      </div>
    </template>

    <ContributeForm @add="addResource" />
  </main>

  <footer class="foot">
    <p class="shell mono">Climate Classroom &middot; Vue 3 &middot; FIT5032</p>
  </footer>
</template>

<style scoped>
.masthead {
  background: var(--card);
  border-bottom: 1px solid var(--line);
}

.masthead__inner {
  display: flex;
  flex-direction: column;
  padding-top: 0.9rem;
  padding-bottom: 0.9rem;
}

.brand {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-weight: 700;
  font-size: 1.05rem;
  letter-spacing: -0.02em;
}

.brand__sub {
  font-size: 0.65rem;
  color: var(--ink-faint);
}

.page {
  padding-top: 2.25rem;
  padding-bottom: 3rem;
}

.intro {
  margin-bottom: 2rem;
}

.stats {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  border: 1px solid var(--line);
  background: var(--card);
  margin-bottom: 1.5rem;
}

.stat {
  padding: 0.9rem 1rem;
}

.stat + .stat {
  border-left: 1px solid var(--line);
}

.stat__value {
  display: block;
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-weight: 700;
  font-size: 1.6rem;
  letter-spacing: -0.03em;
}

.stat__label {
  font-size: 0.62rem;
  color: var(--ink-faint);
}

.filters {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 1.1rem;
  margin-bottom: 1.75rem;
}

.filters__grid {
  display: grid;
  gap: 0.85rem;
  grid-template-columns: 1fr;
}

.filters__count {
  margin: 1rem 0 0;
  padding-top: 0.8rem;
  border-top: 1px solid var(--line);
  font-size: 0.68rem;
  color: var(--ink-faint);
}

.grid {
  display: grid;
  gap: 1rem;
  grid-template-columns: 1fr;
}

.state {
  background: var(--card);
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius);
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

.foot {
  border-top: 1px solid var(--line);
  background: var(--card);
  padding: 1.5rem 0;
  color: var(--ink-faint);
}

/* Small tablets and large phones */
@media (min-width: 576px) {
  .grid {
    grid-template-columns: repeat(2, 1fr);
  }
  .filters__grid {
    grid-template-columns: 1fr 1fr;
  }
  .filters__grid > :first-child {
    grid-column: span 2;
  }
}

/* Tablets */
@media (min-width: 768px) {
  .masthead__inner {
    flex-direction: row;
    align-items: baseline;
    gap: 0.75rem;
  }
  .page {
    padding-top: 3rem;
  }
}

/* Small laptops */
@media (min-width: 992px) {
  .grid {
    grid-template-columns: repeat(3, 1fr);
  }
  .filters__grid {
    grid-template-columns: 2fr 1fr 1fr;
  }
  .filters__grid > :first-child {
    grid-column: auto;
  }
}

/* Desktops */
@media (min-width: 1200px) {
  .grid {
    gap: 1.25rem;
  }
}

/* Wide displays */
@media (min-width: 1400px) {
  .grid {
    grid-template-columns: repeat(4, 1fr);
  }
}
</style>
