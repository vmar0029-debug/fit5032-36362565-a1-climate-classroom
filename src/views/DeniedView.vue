<script setup>
import { useRoute } from 'vue-router'
import { useAuth } from '@/composables/useAuth'

const route = useRoute()
const { isAuthenticated, role } = useAuth()
</script>

<template>
  <div class="page shell narrow">
    <p class="eyebrow mono">403</p>
    <h1>You do not have access to that page</h1>
    <p class="lede">
      <template v-if="isAuthenticated">
        Your account is a {{ role.label.toLowerCase() }}.
      </template>
      <template v-else>Sign in to continue.</template>
    </p>

    <div class="actions">
      <RouterLink class="btn" to="/">Back to the library</RouterLink>
      <RouterLink v-if="!isAuthenticated" class="btn btn--quiet" to="/login">Sign in</RouterLink>
    </div>
  </div>
</template>

<style scoped>
.page { padding-top: 3rem; }
.narrow { max-width: 34rem; }
.eyebrow { color: var(--ember); font-size: 0.68rem; margin: 0 0 0.4rem; }
code { font-family: ui-monospace, Menlo, monospace; font-size: 0.85em; }
.actions { display: flex; gap: 0.6rem; flex-wrap: wrap; margin-top: 1.5rem; }
</style>
