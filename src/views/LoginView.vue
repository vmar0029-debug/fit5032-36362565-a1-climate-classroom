<script setup>
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/composables/useAuth'

const route = useRoute()
const router = useRouter()
const { login } = useAuth()

const form = reactive({ email: '', password: '' })
const touched = reactive({})
const submitted = ref(false)
const busy = ref(false)
const serverError = ref('')

const emailPattern = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i

const errors = computed(() => {
  const found = {}
  if (!form.email.trim()) found.email = 'Enter your email address.'
  else if (!emailPattern.test(form.email.trim())) found.email = 'That is not a valid email address.'
  if (!form.password) found.password = 'Enter your password.'
  return found
})

const isValid = computed(() => Object.keys(errors.value).length === 0)

function errorFor(field) {
  if (field === 'password' && serverError.value) return serverError.value
  return touched[field] || submitted.value ? errors.value[field] : ''
}

async function submit() {
  submitted.value = true
  serverError.value = ''
  if (!isValid.value) return

  busy.value = true
  const result = await login({ email: form.email, password: form.password })
  busy.value = false

  if (!result.ok) {
    serverError.value = result.message
    return
  }

  // Send the visitor back to whatever they were trying to reach.
  router.push(route.query.redirect || '/dashboard')
}
</script>

<template>
  <div class="page shell narrow">
    <h1>Sign in</h1>

    <form class="panel" novalidate @submit.prevent="submit">
      <div class="field">
        <label for="l-email">Email</label>
        <input
          id="l-email"
          v-model="form.email"
          type="email"
          autocomplete="email"
          :aria-invalid="Boolean(errorFor('email'))"
          :aria-describedby="errorFor('email') ? 'l-email-error' : undefined"
          @blur="touched.email = true"
        />
        <p v-if="errorFor('email')" id="l-email-error" class="error mono">{{ errorFor('email') }}</p>
      </div>

      <div class="field">
        <label for="l-password">Password</label>
        <input
          id="l-password"
          v-model="form.password"
          type="password"
          autocomplete="current-password"
          :aria-invalid="Boolean(errorFor('password'))"
          :aria-describedby="errorFor('password') ? 'l-password-error' : undefined"
          @blur="touched.password = true"
          @input="serverError = ''"
        />
        <p v-if="errorFor('password')" id="l-password-error" class="error mono" role="alert">
          {{ errorFor('password') }}
        </p>
      </div>

      <button class="btn" type="submit" :disabled="busy">
        {{ busy ? 'Checking...' : 'Sign in' }}
      </button>
    </form>

    <p class="alt">
      No account yet? <RouterLink to="/register">Create one</RouterLink>.
    </p>

  </div>
</template>

<style scoped>
.page { padding-top: 2.5rem; }
.narrow { max-width: 34rem; }
.panel {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 1.5rem;
  margin-top: 1.5rem;
}
.field { margin-bottom: 1.25rem; }
.error {
  margin: 0.35rem 0 0;
  color: var(--ember);
  font-size: 0.72rem;
  text-transform: none;
  letter-spacing: 0.02em;
}
.alt { margin-top: 1.25rem; color: var(--ink-soft); }
</style>
