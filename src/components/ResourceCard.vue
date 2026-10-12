<script setup>
import { computed } from 'vue'
import StarRating from '@/components/StarRating.vue'
import { useRatings } from '@/composables/useRatings'
import { topicColour } from '@/services/display'

const props = defineProps({
  resource: { type: Object, required: true },
  // Guest view: title and topic only, with a sign in prompt.
  preview: { type: Boolean, default: false }
})

const { aggregate } = useRatings()

const score = computed(() => aggregate(props.resource.id))
const accent = computed(() => topicColour(props.resource.topic))
</script>

<template>
  <article class="card" :style="{ '--accent': accent }">
    <span class="card__accent" aria-hidden="true"></span>

    <div class="card__inner">
      <p class="card__topic mono">{{ resource.topic }}</p>

      <h3 class="card__title">
        <RouterLink :to="`/resource/${resource.id}`">
          {{ resource.title }}
          <span class="card__reach" aria-hidden="true"></span>
        </RouterLink>
      </h3>

      <p v-if="preview" class="card__locked">
        <span aria-hidden="true">&#128274;</span> Sign in to view this resource
      </p>

      <template v-else>
      <p class="card__summary">{{ resource.summary }}</p>

      <ul class="card__facts mono">
        <li>Year {{ resource.level }}</li>
        <li>{{ resource.minutes }} min</li>
        <li class="card__by">{{ resource.contributor }}</li>
      </ul>

      <footer class="card__rating">
        <StarRating :model-value="score.average" readonly size="small" :label="resource.title" />
        <span class="card__score mono">
          <template v-if="score.count">{{ score.average }} &middot; {{ score.count }}</template>
          <template v-else>No ratings</template>
        </span>
      </footer>
      </template>
    </div>
  </article>
</template>

<style scoped>
.card {
  position: relative;
  display: flex;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  overflow: hidden;
  height: 100%;
  box-shadow: var(--shadow-sm);
  transition: box-shadow 0.18s ease, transform 0.18s ease, border-color 0.18s ease;
}

.card:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--line));
  box-shadow: var(--shadow);
  transform: translateY(-3px);
}

/* A thin colour spine so the subject registers before the label is read. */
.card__accent {
  width: 4px;
  flex: 0 0 auto;
  background: var(--accent);
  opacity: 0.85;
}

.card__inner {
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  padding: 1.15rem 1.15rem 0.95rem;
  min-width: 0;
}

.card__topic {
  color: var(--accent);
  font-size: 0.63rem;
  margin: 0 0 0.5rem;
}

.card__title {
  font-size: 1.05rem;
  margin: 0 0 0.5rem;
}

.card__title a {
  color: var(--ink);
  text-decoration: none;
}

.card:hover .card__title a {
  color: var(--accent);
}

/* Stretches the link over the whole card so the entire tile is clickable,
   while the accessible name stays just the title. */
.card__reach {
  position: absolute;
  inset: 0;
}

.card__locked {
  margin: auto 0 0;
  padding-top: 0.75rem;
  border-top: 1px solid var(--line);
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--sky);
}

.card__summary {
  font-size: 0.92rem;
  color: var(--ink-soft);
  margin: 0 0 1rem;
}

.card__facts {
  list-style: none;
  display: flex;
  flex-wrap: wrap;
  gap: 0.3rem 0.75rem;
  padding: 0.7rem 0 0.65rem;
  margin: auto 0 0;
  border-top: 1px solid var(--line);
  font-size: 0.63rem;
  color: var(--ink-faint);
}

.card__by {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 10rem;
}

.card__rating {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.card__score {
  font-size: 0.63rem;
  color: var(--ink-faint);
}
</style>
