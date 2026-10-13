<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import ResourceCard from '@/components/ResourceCard.vue'
import { topicColour } from '@/services/display'
import { useLibrary } from '@/composables/useLibrary'
import { useAuth } from '@/composables/useAuth'

const { state, filters, visible, resources, topics, stats, setFilter, clearFilters, retry, isPreview } =
  useLibrary()
const { can } = useAuth()

// After a coordinator removes a resource from its own page, they land here
// with a short confirmation of what went.
const route = useRoute()
const router = useRouter()
const removedNotice = computed(() => {
  const title = route.query.removed
  if (!title) return ''
  const n = Number(route.query.ratings || 0)
  return `Removed "${title}"${n ? ` and its ${n} ${n === 1 ? 'rating' : 'ratings'}` : ''}.`
})
function dismissRemoved() {
  router.replace({ name: 'library' })
}
</script>

<template>
  <div class="page shell">
    <p v-if="removedNotice" class="removed" role="status">
      {{ removedNotice }}
      <button type="button" class="removed__close" aria-label="Dismiss" @click="dismissRemoved">&times;</button>
    </p>

    <section class="hero">
      <div class="hero__copy">
        <span class="badge badge--accent">
          <span class="badge__dot" aria-hidden="true"></span>
          Free to use &middot; not for profit
        </span>
        <h1>Find something you can teach this week</h1>
      </div>

      <div v-if="state.status === 'ready'" class="hero__figures">
        <div class="figure">
          <span class="figure__value">{{ stats.count }}</span>
          <span class="figure__label mono">resources</span>
        </div>
        <div class="figure">
          <span class="figure__value">{{ stats.topics }}</span>
          <span class="figure__label mono">topics</span>
        </div>
        <div v-if="!isPreview" class="figure">
          <span class="figure__value">{{ stats.minutes }}</span>
          <span class="figure__label mono">avg minutes</span>
        </div>
      </div>
    </section>

    <nav v-if="state.status === 'ready'" class="chips" aria-label="Jump to a topic">
      <button
        v-for="topic in topics"
        :key="topic"
        type="button"
        class="chip"
        :class="{ 'chip--on': filters.topic === topic }"
        :style="{ '--chip': topicColour(topic) }"
        @click="setFilter('topic', topic)"
      >
        {{ topic }}
      </button>
    </nav>

    <section v-if="state.status === 'ready'" class="filters panel" aria-label="Filter the library">
      <div class="filters__grid">
        <div>
          <label for="q">Search</label>
          <input
            id="q"
            type="search"
            placeholder="Try water or energy"
            :value="filters.query"
            @input="setFilter('query', $event.target.value)"
          />
        </div>
        <div v-if="!isPreview">
          <label for="s">Order by</label>
          <select id="s" :value="filters.sort" @change="setFilter('sort', $event.target.value)">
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

    <p v-if="state.status === 'loading'" class="mono state">Loading the library...</p>

    <div v-else-if="state.status === 'error'" class="state state--error">
      <p><strong>The library did not load.</strong> {{ state.error }}</p>
      <button class="btn" type="button" @click="retry">Try again</button>
    </div>

    <template v-else>
      <!-- Cards use h3, so the list needs an h2 above it (WCAG 1.3.1). -->
      <h2 class="visually-hidden">Resources</h2>
      <div v-if="visible.length" class="grid">
        <ResourceCard v-for="item in visible" :key="item.id" :resource="item" :preview="isPreview" />
      </div>

      <div v-else class="state state--empty">
        <p>Nothing matches those filters yet.</p>
        <button class="btn btn--quiet" type="button" @click="clearFilters">Clear filters</button>
      </div>

    </template>
  </div>
</template>

<style scoped>
.page {
  padding-top: 2.25rem;
  padding-bottom: 1rem;
}

.removed {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 1rem;
  padding: 0.7rem 1rem;
  margin: 0 0 1.5rem;
  background: color-mix(in srgb, var(--moss) 9%, white);
  border: 1px solid color-mix(in srgb, var(--moss) 35%, transparent);
  border-radius: var(--radius);
  color: var(--moss);
}

.removed__close {
  background: none;
  border: 0;
  font-size: 1.3rem;
  line-height: 1;
  color: inherit;
  cursor: pointer;
}

.hero {
  display: flex;
  flex-direction: column;
  gap: 1.75rem;
  padding-bottom: 2rem;
  margin-bottom: 1.75rem;
  border-bottom: 1px solid var(--line);
}

.hero__copy h1 {
  margin: 0.85rem 0 0.6rem;
}

.hero__copy .lede {
  margin: 0;
}

.hero__figures {
  display: flex;
  gap: 2.25rem;
  flex-wrap: wrap;
}

.figure {
  display: flex;
  flex-direction: column;
  position: relative;
  padding-left: 0.85rem;
}

.figure::before {
  content: "";
  position: absolute;
  inset: 0.15rem auto 0.2rem 0;
  width: 2px;
  background: var(--line-strong);
}

.figure:first-child::before { background: var(--moss); }
.figure:nth-child(2)::before { background: var(--sky); }
.figure:nth-child(3)::before { background: var(--topic-energy); }

.figure__value {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-weight: 700;
  font-size: 1.7rem;
  line-height: 1.05;
  letter-spacing: -0.03em;
}

.figure__label {
  font-size: 0.6rem;
  color: var(--ink-faint);
  margin-top: 0.15rem;
}

.chips {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-bottom: 1rem;
}

.chip {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.66rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 0.35rem 0.7rem;
  border-radius: 999px;
  border: 1px solid var(--line);
  background: var(--card);
  color: var(--ink-soft);
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
}

.chip:hover {
  border-color: var(--chip);
  color: color-mix(in srgb, var(--chip) 70%, #000);
}

.chip--on {
  /* Darkened so white text passes 4.5:1 for every topic colour (WCAG 1.4.3). */
  border-color: color-mix(in srgb, var(--chip) 70%, #000);
  color: #fff;
  background: color-mix(in srgb, var(--chip) 70%, #000);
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
  gap: 1.1rem;
  grid-template-columns: 1fr;
}

.state {
  background: var(--card);
  border: 1px dashed var(--line-strong);
  border-radius: var(--radius-lg);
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

.cta {
  margin-top: 1.75rem;
  color: var(--ink-soft);
  font-size: 0.95rem;
}

@media (min-width: 576px) {
  .grid { grid-template-columns: repeat(2, 1fr); }
  .filters__grid { grid-template-columns: 1fr 1fr; }
  .filters__grid > :first-child { grid-column: span 2; }
}

@media (min-width: 768px) {
  .page { padding-top: 3rem; }
  .hero {
    flex-direction: row;
    align-items: flex-end;
    justify-content: space-between;
    gap: 3rem;
  }
  .hero__copy { max-width: 34rem; }
}

@media (min-width: 992px) {
  .grid { grid-template-columns: repeat(3, 1fr); }
  .filters__grid { grid-template-columns: 2fr 1fr; }
  .filters__grid > :first-child { grid-column: auto; }
}

@media (min-width: 1200px) {
  .grid { gap: 1.25rem; }
}

@media (min-width: 1400px) {
  .grid { grid-template-columns: repeat(4, 1fr); }
}
</style>
