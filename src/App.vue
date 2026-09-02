<script setup>
import { onMounted } from 'vue'
import SiteNav from '@/components/SiteNav.vue'
import { useAuth } from '@/composables/useAuth'
import { useLibrary } from '@/composables/useLibrary'
import { useRatings } from '@/composables/useRatings'

const { init } = useAuth()
const { loadResources } = useLibrary()
const { loadRatings } = useRatings()

onMounted(async () => {
  await init()
  await Promise.all([loadResources(), loadRatings()])
})
</script>

<template>
  <a class="skip" href="#main">Skip to content</a>

  <SiteNav />

  <main id="main">
    <RouterView v-slot="{ Component }">
      <Transition name="fade" mode="out-in">
        <component :is="Component" />
      </Transition>
    </RouterView>
  </main>

  <footer class="foot">
    <p class="shell mono">Climate Classroom &middot; Vue 3 &middot; FIT5032</p>
  </footer>
</template>

<style scoped>
.skip {
  position: absolute;
  left: -9999px;
  background: var(--ink);
  color: var(--paper);
  padding: 0.6rem 1rem;
  z-index: 40;
}

.skip:focus {
  left: 0;
}

.foot {
  border-top: 1px solid var(--line);
  background: var(--card);
  padding: 1.5rem 0;
  color: var(--ink-faint);
  margin-top: 3rem;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.16s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
