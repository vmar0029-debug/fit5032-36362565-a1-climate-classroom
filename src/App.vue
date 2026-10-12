<script setup>
import { onMounted, watch } from 'vue'
import SiteNav from '@/components/SiteNav.vue'
import { useAuth } from '@/composables/useAuth'
import { useLibrary } from '@/composables/useLibrary'
import { useRatings } from '@/composables/useRatings'
import { useTrips } from '@/composables/useTrips'
import { useSaves } from '@/composables/useSaves'

const { init, currentUser, isAuthenticated } = useAuth()
const { loadResources } = useLibrary()
const { loadRatings, stopRatings } = useRatings()
const { watchMine: watchTrips } = useTrips()
const { watchMine: watchSaves } = useSaves()

// Saved trips and saved resources follow whoever is signed in: start on sign
// in, clear on sign out.
watch(() => currentUser.value?.id, (id) => {
  watchTrips(id)
  watchSaves(id)
})

// Guests get titles only; signing in switches to full resources and ratings.
function loadFor(signedIn) {
  loadResources(signedIn ? 'full' : 'titles')
  if (signedIn) loadRatings()
  else stopRatings()
}

onMounted(async () => {
  await init()
  loadFor(isAuthenticated.value)
  watch(isAuthenticated, loadFor)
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

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.16s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
