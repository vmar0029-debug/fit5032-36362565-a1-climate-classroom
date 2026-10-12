<script setup>
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuth, ROLES, SELF_SERVICE_ROLES } from '@/composables/useAuth'

const router = useRouter()
const route = useRoute()
const { register } = useAuth()

const form = reactive({
  name: '',
  email: '',
  password: '',
  confirm: '',
  // The welcome page links here with ?role=educator or ?role=learner.
  role: SELF_SERVICE_ROLES.includes(route.query.role) ? route.query.role : 'learner'
})

const touched = reactive({})
const submitted = ref(false)
const busy = ref(false)
const serverErrors = reactive({})

// Only the self service roles are offered. Coordinators are promoted by
// another coordinator from the admin Accounts table.
const roles = SELF_SERVICE_ROLES.map((id) => ROLES[id])
const emailPattern = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i

/** Strength is reported, not enforced beyond the minimum, so the advice is useful
 *  without blocking someone using a long passphrase of only lowercase letters. */
const strength = computed(() => {
  const value = form.password
  let points = 0
  if (value.length >= 8) points += 1
  if (value.length >= 12) points += 1
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) points += 1
  if (/\d/.test(value)) points += 1
  if (/[^A-Za-z0-9]/.test(value)) points += 1
  return { points, label: ['Very weak', 'Weak', 'Fair', 'Good', 'Strong', 'Strong'][points] }
})

const errors = computed(() => {
  const found = {}

  if (!form.name.trim()) found.name = 'Enter your name.'
  else if (form.name.trim().length < 2) found.name = 'Names need at least 2 characters.'
  else if (form.name.trim().length > 60) found.name = 'Keep your name under 60 characters.'

  if (!form.email.trim()) found.email = 'Enter an email address.'
  else if (!emailPattern.test(form.email.trim()))
    found.email = 'Enter an address in the form name@example.com.'

  if (!form.password) found.password = 'Choose a password.'
  else if (form.password.length < 8)
    found.password = `Use at least 8 characters. You have ${form.password.length}.`
  else if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password))
    found.password = 'Include at least one letter and one number.'

  if (!form.confirm) found.confirm = 'Type the password again.'
  else if (form.confirm !== form.password) found.confirm = 'The two passwords do not match.'

  if (!SELF_SERVICE_ROLES.includes(form.role)) found.role = 'Choose a role.'

  for (const [field, message] of Object.entries(serverErrors)) {
    if (message) found[field] = message
  }

  return found
})

const isValid = computed(() => Object.keys(errors.value).length === 0)

function errorFor(field) {
  return touched[field] || submitted.value ? errors.value[field] : ''
}

async function submit() {
  submitted.value = true
  for (const key of Object.keys(serverErrors)) delete serverErrors[key]
  if (!isValid.value) return

  busy.value = true
  const result = await register({
    name: form.name,
    email: form.email,
    password: form.password,
    role: form.role
  })
  busy.value = false

  if (!result.ok) {
    serverErrors[result.field] = result.message
    return
  }

  router.push(route.query.redirect || '/dashboard')
}
</script>

<template>
  <div class="page shell narrow">
    <h1>Create an account</h1>

    <form class="panel" novalidate @submit.prevent="submit">
      <div class="field">
        <label for="r-name">Your name</label>
        <input
          id="r-name"
          v-model="form.name"
          type="text"
          autocomplete="name"
          :aria-invalid="Boolean(errorFor('name'))"
          @blur="touched.name = true"
        />
        <p v-if="errorFor('name')" class="error mono">{{ errorFor('name') }}</p>
      </div>

      <div class="field">
        <label for="r-email">Email</label>
        <input
          id="r-email"
          v-model="form.email"
          type="email"
          autocomplete="email"
          :aria-invalid="Boolean(errorFor('email'))"
          @blur="touched.email = true"
          @input="delete serverErrors.email"
        />
        <p v-if="errorFor('email')" class="error mono">{{ errorFor('email') }}</p>
      </div>

      <fieldset class="field roles">
        <legend>What will you use this for?</legend>
        <label v-for="option in roles" :key="option.id" class="role">
          <input v-model="form.role" type="radio" :value="option.id" name="role" />
          <span><strong>{{ option.label }}</strong></span>
        </label>
        <p v-if="errorFor('role')" class="error mono">{{ errorFor('role') }}</p>
      </fieldset>

      <div class="field">
        <label for="r-password">
          Password
          <span v-if="form.password" class="counter mono">{{ strength.label }}</span>
        </label>
        <input
          id="r-password"
          v-model="form.password"
          type="password"
          autocomplete="new-password"
          :aria-invalid="Boolean(errorFor('password'))"
          @blur="touched.password = true"
        />
        <span class="meter" aria-hidden="true">
          <span :style="{ width: (strength.points / 5) * 100 + '%' }"></span>
        </span>
        <p v-if="errorFor('password')" class="error mono">{{ errorFor('password') }}</p>
        <p v-else class="hint">At least 8 characters, with a letter and a number.</p>
      </div>

      <div class="field">
        <label for="r-confirm">Confirm password</label>
        <input
          id="r-confirm"
          v-model="form.confirm"
          type="password"
          autocomplete="new-password"
          :aria-invalid="Boolean(errorFor('confirm'))"
          @blur="touched.confirm = true"
        />
        <p v-if="errorFor('confirm')" class="error mono">{{ errorFor('confirm') }}</p>
      </div>

      <button class="btn" type="submit" :disabled="busy">
        {{ busy ? 'Creating...' : 'Create account' }}
      </button>
    </form>

    <p class="alt">Already have an account? <RouterLink to="/login">Sign in</RouterLink>.</p>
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
.field { margin-bottom: 1.35rem; }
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
.counter { float: right; color: var(--ink-faint); font-size: 0.65rem; }
.meter {
  display: block;
  height: 4px;
  background: var(--line);
  margin-top: 0.4rem;
}
.meter > span {
  display: block;
  height: 100%;
  background: var(--moss);
  transition: width 0.2s ease;
}
.error {
  margin: 0.35rem 0 0;
  color: var(--ember);
  font-size: 0.72rem;
  text-transform: none;
  letter-spacing: 0.02em;
}
.hint { margin: 0.35rem 0 0; font-size: 0.82rem; color: var(--ink-faint); }
.alt { margin-top: 1.25rem; color: var(--ink-soft); }
</style>
