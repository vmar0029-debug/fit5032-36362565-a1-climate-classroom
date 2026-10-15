<script setup>
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth, ROLES, SELF_SERVICE_ROLES } from '@/composables/useAuth'

/**
 * Shown once, the first time someone signs in with Google (BR D.1).
 *
 * Google sign in skips the registration form, so this is where a Google user
 * picks learner or educator, the same two choices the form offers. Coordinator
 * is never offered here, and the Firestore rules refuse it on the server too.
 */
const route = useRoute()
const router = useRouter()
const { currentUser, chooseRole, logout } = useAuth()

const roles = SELF_SERVICE_ROLES.map((id) => ROLES[id])
const picked = ref(SELF_SERVICE_ROLES.includes(route.query.role) ? route.query.role : 'learner')
const busy = ref(false)
const problem = ref('')

async function save() {
  problem.value = ''
  busy.value = true
  const result = await chooseRole(picked.value)
  busy.value = false
  if (!result.ok) {
    problem.value = result.message
    return
  }
  router.replace(route.query.redirect || '/dashboard')
}

async function cancel() {
  await logout()
  router.replace({ name: 'welcome' })
}
</script>

<template>
  <div class="page shell narrow">
    <h1>Choose your role</h1>
    <p class="lead">
      Welcome{{ currentUser?.name ? `, ${currentUser.name}` : '' }}. This is your first time signing in
      with Google, so tell us how you will use Climate Classroom. You only do this once.
    </p>

    <form class="panel" novalidate @submit.prevent="save">
      <p v-if="problem" class="banner banner--error" role="alert">{{ problem }}</p>

      <fieldset class="roles">
        <legend>What will you use this for?</legend>
        <label v-for="option in roles" :key="option.id" class="role">
          <input v-model="picked" type="radio" :value="option.id" name="role" />
          <span>
            <strong>{{ option.label }}</strong>
            <span class="role__hint">
              {{ option.id === 'educator'
                ? 'Share lessons, draft them with Gemini, and plan excursions.'
                : 'Browse, save and rate lessons, and get email alerts for topics you follow.' }}
            </span>
          </span>
        </label>
      </fieldset>

      <button class="btn" type="submit" :disabled="busy">
        {{ busy ? 'Saving...' : 'Continue' }}
      </button>
    </form>

    <p class="alt">
      Not you, or changed your mind?
      <button class="link" type="button" @click="cancel">Sign out</button>.
    </p>
  </div>
</template>

<style scoped>
.page { padding-top: 2.5rem; }
.narrow { max-width: 34rem; }
.lead { color: var(--ink-soft); }
.panel {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 1.5rem;
  margin-top: 1.5rem;
}
.roles { border: 0; padding: 0; margin: 0 0 1.35rem; }
.roles legend {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.9rem;
  margin-bottom: 0.5rem;
  padding: 0;
}
.role {
  display: flex;
  gap: 0.6rem;
  align-items: flex-start;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 0.7rem 0.8rem;
  margin-bottom: 0.5rem;
  cursor: pointer;
}
.role:hover { border-color: var(--sky); }
.role input { width: auto; margin-top: 0.25rem; }
.role__hint { display: block; font-size: 0.85rem; color: var(--ink-soft); margin-top: 0.15rem; }
.banner {
  border-left: 3px solid var(--ember);
  background: var(--warn-bg);
  padding: 0.7rem 0.9rem;
  border-radius: var(--radius);
  margin: 0 0 1rem;
}
.alt { margin-top: 1.25rem; color: var(--ink-soft); }
.link {
  background: none;
  border: 0;
  padding: 0;
  font: inherit;
  color: var(--sky);
  text-decoration: underline;
  cursor: pointer;
}
</style>
