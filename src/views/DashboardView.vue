<script setup>
import { computed } from 'vue'
import StarRating from '@/components/StarRating.vue'
import { useAuth } from '@/composables/useAuth'
import { useLibrary } from '@/composables/useLibrary'
import { useRatings } from '@/composables/useRatings'
import { avatarTone, initials } from '@/services/display'

const { currentUser, role, can } = useAuth()
const { contributionsBy, findById } = useLibrary()
const { state: ratingState } = useRatings()

const mine = computed(() => contributionsBy(currentUser.value.id))

const myRatings = computed(() =>
  ratingState.own
    .filter((r) => r.userId === currentUser.value.id)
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

    <div class="metrics metrics--two">
      <div class="metric" style="--metric-accent: var(--moss)">
        <span class="metric__value">{{ mine.length }}</span>
        <span class="metric__label">resources shared</span>
      </div>
      <div class="metric" style="--metric-accent: var(--ember)">
        <span class="metric__value">{{ myRatings.length }}</span>
        <span class="metric__label">resources rated</span>
      </div>
    </div>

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
</style>
