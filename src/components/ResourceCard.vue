<script setup>
defineProps({
  resource: { type: Object, required: true }
})
</script>

<template>
  <article class="card">
    <p class="card__topic mono">{{ resource.topic }}</p>
    <h3 class="card__title">{{ resource.title }}</h3>
    <p class="card__summary">{{ resource.summary }}</p>
    <ul class="card__facts mono">
      <li>Year {{ resource.level }}</li>
      <li>{{ resource.minutes }} min</li>
      <li>{{ resource.contributor }}</li>
    </ul>
  </article>
</template>

<style scoped>
.card {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 1.15rem;
  display: flex;
  flex-direction: column;
  height: 100%;
  transition: border-color 0.15s ease, transform 0.15s ease;
}

.card:hover {
  border-color: var(--sky);
  transform: translateY(-2px);
}

.card__topic {
  color: var(--moss);
  font-size: 0.68rem;
  margin: 0 0 0.5rem;
}

.card__title {
  font-size: 1.05rem;
  margin: 0 0 0.5rem;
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
  gap: 0.35rem 0.9rem;
  padding: 0.7rem 0 0;
  margin: auto 0 0;
  border-top: 1px solid var(--line);
  font-size: 0.68rem;
  color: var(--ink-faint);
}
</style>
