<script setup>
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/composables/useAuth'
import { avatarTone, initials } from '@/services/display'

const route = useRoute()
const router = useRouter()
const { currentUser, isAuthenticated, role, can, logout } = useAuth()

const open = ref(false)
watch(() => route.fullPath, () => { open.value = false })

/** The nav only shows what the visitor may actually reach. */
const links = computed(() => {
  // Guests only see the welcome page; everything else needs an account.
  if (!isAuthenticated.value) return [{ to: '/welcome', label: 'Home' }]
  const list = [{ to: '/', label: 'Library' }, { to: '/venues', label: 'Excursions' }]
  if (can('resource.create')) list.push({ to: '/contribute', label: 'Share a resource' })
  if (isAuthenticated.value) list.push({ to: '/dashboard', label: 'Dashboard' })
  if (can('admin.view')) list.push({ to: '/admin', label: 'Admin' })
  return list
})

// Wait for sign out to finish, then go to the guest home page. Pushing '/'
// did nothing when already on the library, so guests saw locked cards.
async function signOut() {
  open.value = false
  await logout()
  router.replace({ name: 'welcome' })
}
</script>

<template>
  <header class="masthead">
    <div class="shell masthead__inner">
      <RouterLink to="/" class="brand">
        <span class="brand__name">Climate Classroom</span>
        <span class="brand__sub mono">Teaching resources, shared</span>
      </RouterLink>

      <button
        class="masthead__toggle mono"
        type="button"
        :aria-expanded="open"
        aria-controls="site-nav"
        @click="open = !open"
      >
        {{ open ? 'Close' : 'Menu' }}
      </button>

      <nav id="site-nav" class="nav" :class="{ 'nav--open': open }" aria-label="Main">
        <RouterLink v-for="link in links" :key="link.to" :to="link.to" class="nav__link">
          {{ link.label }}
        </RouterLink>

        <span v-if="isAuthenticated" class="nav__account">
          <RouterLink to="/dashboard" class="chip-user">
            <span
              class="avatar avatar--small"
              :class="`avatar--${avatarTone(currentUser.id)}`"
              aria-hidden="true"
            >{{ initials(currentUser.name) }}</span>
            <span class="chip-user__text">
              <span class="chip-user__name">{{ currentUser.name }}</span>
              <span class="chip-user__role mono">{{ role?.label || 'New account' }}</span>
            </span>
          </RouterLink>
          <button class="btn btn--quiet nav__btn" type="button" @click="signOut">Sign out</button>
        </span>

        <span v-else class="nav__account">
          <RouterLink to="/login" class="nav__link">Sign in</RouterLink>
          <RouterLink to="/register" class="btn nav__btn">Create account</RouterLink>
        </span>
      </nav>
    </div>
  </header>
</template>

<style scoped>
.masthead {
  background: color-mix(in srgb, var(--card) 88%, transparent);
  backdrop-filter: saturate(180%) blur(10px);
  border-bottom: 1px solid var(--line);
  position: sticky;
  top: 0;
  z-index: 20;
}

.masthead__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.6rem;
  padding-top: 0.85rem;
  padding-bottom: 0.85rem;
}

.brand {
  display: flex;
  flex-direction: column;
  text-decoration: none;
  color: inherit;
  line-height: 1.2;
}

.brand__name {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-weight: 700;
  font-size: 1.05rem;
  letter-spacing: -0.02em;
}

.brand__sub {
  font-size: 0.62rem;
  color: var(--ink-faint);
}

.masthead__toggle {
  background: transparent;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  padding: 0.35rem 0.7rem;
  color: var(--ink);
  cursor: pointer;
}

.nav {
  display: none;
  width: 100%;
  flex-direction: column;
  gap: 0.1rem;
}

.nav--open {
  display: flex;
}

.nav__link {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.92rem;
  color: var(--ink-soft);
  text-decoration: none;
  padding: 0.5rem 0;
  border-top: 1px solid var(--line);
}

.nav__link:hover {
  color: var(--sky);
}

.nav__link.router-link-active {
  color: var(--ink);
  font-weight: 700;
}

.nav__account {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.6rem;
  padding: 0.6rem 0;
  border-top: 1px solid var(--line);
}

.chip-user {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.25rem 0.6rem 0.25rem 0.3rem;
  border: 1px solid var(--line);
  border-radius: 999px;
  text-decoration: none;
  color: inherit;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.chip-user:hover {
  border-color: var(--sky);
  background: var(--paper);
}

.chip-user__text {
  display: flex;
  flex-direction: column;
  line-height: 1.15;
}

.chip-user__name {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.78rem;
  font-weight: 700;
}

.chip-user__role {
  font-size: 0.55rem;
  color: var(--ink-faint);
}

.nav__btn {
  padding: 0.35rem 0.75rem;
  font-size: 0.78rem;
  text-decoration: none;
}

@media (min-width: 768px) {
  .masthead__toggle {
    display: none;
  }

  .nav {
    display: flex;
    flex-direction: row;
    align-items: center;
    width: auto;
    gap: 1.4rem;
  }

  .nav__link {
    border-top: 0;
    padding: 0.1rem 0 0.2rem;
    border-bottom: 2px solid transparent;
  }

  .nav__link.router-link-active {
    border-bottom-color: var(--ember);
  }

  .nav__account {
    border-top: 0;
    padding: 0;
    margin-left: 0.6rem;
    padding-left: 1.2rem;
    border-left: 1px solid var(--line);
  }
}
</style>
