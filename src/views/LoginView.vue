<script setup>
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth } from '@/composables/useAuth'

const route = useRoute()
const router = useRouter()
const { login, loginWithGoogle, resetPassword } = useAuth()

const form = reactive({ email: '', password: '' })
const touched = reactive({})
const submitted = ref(false)
const busy = ref('')
const serverError = reactive({ field: '', message: '' })
const notice = ref('')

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
  if (serverError.field === field) return serverError.message
  return touched[field] || submitted.value ? errors.value[field] : ''
}

function clearServerError() {
  serverError.field = ''
  serverError.message = ''
}

/** Arrived from an alert email link, or by opening a resource as a guest. */
const fromEmail = computed(() => String(route.query.redirect || '').startsWith('/r/'))
const toResource = computed(() => String(route.query.redirect || '').startsWith('/resource/'))

/** Sends the visitor wherever the guard intercepted them, or to the dashboard. */
function proceed() {
  router.push(route.query.redirect || '/dashboard')
}

async function submit() {
  submitted.value = true
  clearServerError()
  notice.value = ''
  if (!isValid.value) return

  busy.value = 'password'
  const result = await login({ email: form.email, password: form.password })
  busy.value = ''

  if (!result.ok) {
    serverError.field = result.field
    serverError.message = result.message
    return
  }
  proceed()
}

async function google() {
  clearServerError()
  notice.value = ''
  busy.value = 'google'
  const result = await loginWithGoogle()
  busy.value = ''

  if (!result.ok) {
    serverError.field = 'form'
    serverError.message = result.message
    return
  }
  proceed()
}

/** Password recovery is part of a usable login flow, not an extra. */
async function forgot() {
  clearServerError()
  notice.value = ''

  if (!form.email.trim() || !emailPattern.test(form.email.trim())) {
    touched.email = true
    serverError.field = 'email'
    serverError.message = 'Enter your email address first, then choose reset.'
    return
  }

  busy.value = 'reset'
  const result = await resetPassword(form.email)
  busy.value = ''

  // The same confirmation either way, so the form cannot be used to discover
  // which addresses have accounts.
  notice.value = 'If an account exists for that address, a reset link is on its way.'
  if (!result.ok && result.field === 'form') {
    serverError.field = 'form'
    serverError.message = result.message
    notice.value = ''
  }
}
</script>

<template>
  <div class="page shell narrow">
    <h1>Sign in</h1>
    <p v-if="fromEmail" class="from-email">Sign in to open the resource from your email.</p>
    <p v-else-if="toResource" class="from-email">Sign in or create a free account to view this resource.</p>

    <div class="panel">
      <button
        class="btn btn--quiet provider"
        type="button"
        :disabled="busy !== ''"
        @click="google"
      >
        <svg class="provider__mark" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
          <path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.3-.2-1.9H9v3.5h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.5z"/>
          <path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-2.9-2.3c-.8.6-1.9.9-3.1.9-2.4 0-4.4-1.6-5.1-3.8H.9v2.3A9 9 0 0 0 9 18z"/>
          <path fill="#FBBC05" d="M3.9 10.6a5.4 5.4 0 0 1 0-3.4V4.9H.9a9 9 0 0 0 0 8.1l3-2.4z"/>
          <path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.4 1.3l2.6-2.6A9 9 0 0 0 .9 4.9l3 2.3C4.6 5.1 6.6 3.6 9 3.6z"/>
        </svg>
        {{ busy === 'google' ? 'Opening Google...' : 'Continue with Google' }}
      </button>

      <p class="divider"><span>or use your email</span></p>

      <p v-if="serverError.field === 'form'" class="banner banner--error" role="alert">
        {{ serverError.message }}
      </p>
      <p v-if="notice" class="banner" role="status">{{ notice }}</p>

      <form novalidate @submit.prevent="submit">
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
            @input="clearServerError"
          />
          <p v-if="errorFor('email')" id="l-email-error" class="error mono">
            {{ errorFor('email') }}
          </p>
        </div>

        <div class="field">
          <div class="field__top">
            <label for="l-password">Password</label>
            <button class="link" type="button" :disabled="busy !== ''" @click="forgot">
              Forgot password?
            </button>
          </div>
          <input
            id="l-password"
            v-model="form.password"
            type="password"
            autocomplete="current-password"
            :aria-invalid="Boolean(errorFor('password'))"
            :aria-describedby="errorFor('password') ? 'l-password-error' : undefined"
            @blur="touched.password = true"
            @input="clearServerError"
          />
          <p v-if="errorFor('password')" id="l-password-error" class="error mono" role="alert">
            {{ errorFor('password') }}
          </p>
        </div>

        <button class="btn" type="submit" :disabled="busy !== ''">
          {{ busy === 'password' ? 'Checking...' : 'Sign in' }}
        </button>
      </form>
    </div>

    <p class="alt">
      No account yet?
      <RouterLink :to="{ name: 'register', query: route.query.redirect ? { redirect: route.query.redirect } : {} }">Create one</RouterLink>.
    </p>
  </div>
</template>

<style scoped>
.page { padding-top: 2.5rem; }
.narrow { max-width: 34rem; }

.panel {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  padding: 1.5rem;
  margin-top: 1.5rem;
  box-shadow: var(--shadow-sm);
}

.provider {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
  width: 100%;
}

.provider__mark {
  width: 1.05rem;
  height: 1.05rem;
}

.divider {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin: 1.35rem 0;
  color: var(--ink-faint);
  font-size: 0.78rem;
}

.divider::before,
.divider::after {
  content: "";
  flex: 1 1 auto;
  height: 1px;
  background: var(--line);
}

.field { margin-bottom: 1.25rem; }

.field__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
}

.link {
  border: 0;
  background: none;
  padding: 0;
  font-size: 0.8rem;
  color: var(--sky);
  cursor: pointer;
  text-decoration: underline;
  text-underline-offset: 2px;
}

.banner {
  border-left: 3px solid var(--moss);
  background: var(--paper);
  padding: 0.7rem 0.9rem;
  border-radius: var(--radius);
  margin-bottom: 1rem;
}

.banner--error {
  border-left-color: var(--ember);
  background: var(--warn-bg);
}

.error {
  margin: 0.35rem 0 0;
  color: var(--ember);
  font-size: 0.72rem;
  text-transform: none;
  letter-spacing: 0.02em;
}

.alt { margin-top: 1.25rem; color: var(--ink-soft); }
.from-email {
  margin: -0.25rem 0 1.25rem;
  padding: 0.65rem 0.9rem;
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--sky) 9%, white);
  border: 1px solid color-mix(in srgb, var(--sky) 35%, transparent);
  color: var(--sky);
}
</style>
