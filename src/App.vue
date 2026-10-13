<script setup>
import { nextTick, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import SiteNav from '@/components/SiteNav.vue'
import { useAuth } from '@/composables/useAuth'
import { useLibrary } from '@/composables/useLibrary'
import { useRatings } from '@/composables/useRatings'
import { useTrips } from '@/composables/useTrips'
import { useSaves } from '@/composables/useSaves'

const route = useRoute()
const router = useRouter()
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

// After moving to another page, focus goes to its main heading, so screen
// reader users hear where they are and keyboard users start at the top of the
// new content instead of the old link (WCAG 2.4.3). Not on the first load.
watch(() => route.path, async (now, before) => {
  if (!before) return
  await new Promise((r) => setTimeout(r, 200)) // after the fade transition
  await nextTick()
  const heading = document.querySelector('#main h1')
  if (heading) {
    heading.setAttribute('tabindex', '-1')
    heading.focus({ preventScroll: true })
  }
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
  watch(isAuthenticated, (signedIn) => {
    loadFor(signedIn)
    // Signed out on a members-only page (another tab, expired session):
    // send the guest to the welcome page instead of leaving them there.
    if (!signedIn && (route.meta.requiresAuth || route.meta.requires || route.name === 'library')) {
      router.replace({ name: 'welcome' })
    }
  })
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

  <footer class="site-foot">
    <div class="shell site-foot__inner">
      <p>Climate Classroom. Free climate teaching resources, shared by educators.</p>
      <nav aria-label="Footer">
        <RouterLink to="/developers">Open data API</RouterLink>
      </nav>
    </div>
  </footer>
</template>

<style scoped>
.site-foot {
  border-top: 1px solid var(--line);
  margin-top: 3rem;
  padding: 1.5rem 0;
  font-size: 0.9rem;
  color: var(--ink-soft);
}

.site-foot__inner {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.5rem 1.5rem;
}

.site-foot p {
  margin: 0;
}

.site-foot a {
  color: var(--sky);
  font-weight: 600;
}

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
