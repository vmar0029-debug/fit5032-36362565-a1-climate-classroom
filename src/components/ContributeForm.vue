<script setup>
import { computed, reactive, ref } from 'vue'

const emit = defineEmits(['add'])

const form = reactive({
  title: '',
  summary: '',
  topic: '',
  level: '',
  minutes: '',
  email: ''
})

const topics = ['Climate science', 'Water', 'Energy', 'Biodiversity', 'Waste']

const touched = reactive({})
const submitted = ref(false)
const saved = ref('')

const emailPattern = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i

/**
 * All rules live in one computed object so the messages update as the person
 * types, rather than only when the form is submitted.
 */
const errors = computed(() => {
  const found = {}

  // Required field
  if (!form.title.trim()) found.title = 'Give the resource a title.'
  else if (form.title.trim().length < 8) found.title = 'Use at least 8 characters so it is findable.'

  // Required field with a minimum length
  if (!form.summary.trim()) found.summary = 'Say what learners actually do.'
  else if (form.summary.trim().length < 30)
    found.summary = `Write at least 30 characters. You have ${form.summary.trim().length}.`

  if (!form.topic) found.topic = 'Choose a topic.'

  // Number range
  if (form.level === '') found.level = 'Enter a year level.'
  else if (Number(form.level) < 1 || Number(form.level) > 12)
    found.level = 'Year level must be between 1 and 12.'

  if (form.minutes === '') found.minutes = 'Enter how long it takes.'
  else if (Number(form.minutes) < 5 || Number(form.minutes) > 240)
    found.minutes = 'Enter a duration between 5 and 240 minutes.'

  // Email format
  if (!form.email.trim()) found.email = 'We need a contact address.'
  else if (!emailPattern.test(form.email.trim()))
    found.email = 'Enter an address in the form name@example.com.'

  return found
})

const isValid = computed(() => Object.keys(errors.value).length === 0)

/** An error is only shown once the field has been left, or the form sent. */
function errorFor(field) {
  return touched[field] || submitted.value ? errors.value[field] : ''
}

function submit() {
  submitted.value = true
  saved.value = ''
  if (!isValid.value) return

  emit('add', {
    title: form.title.trim(),
    summary: form.summary.trim(),
    topic: form.topic,
    level: Number(form.level),
    minutes: Number(form.minutes),
    contributor: 'You'
  })

  saved.value = form.title.trim()
  reset()
}

function reset() {
  Object.assign(form, { title: '', summary: '', topic: '', level: '', minutes: '', email: '' })
  for (const key of Object.keys(touched)) delete touched[key]
  submitted.value = false
}
</script>

<template>
  <section class="form-block">
    <h2>Share a resource</h2>


    <p v-if="saved" class="banner banner--ok" role="status">
      <strong>{{ saved }}</strong> was added to the library above.
    </p>

    <p v-if="submitted && !isValid" class="banner banner--error" role="alert">
      Some fields still need attention. They are marked below.
    </p>

    <form novalidate @submit.prevent="submit">
      <div class="field">
        <label for="f-title">Title</label>
        <input
          id="f-title"
          v-model="form.title"
          type="text"
          :aria-invalid="Boolean(errorFor('title'))"
          :aria-describedby="errorFor('title') ? 'f-title-error' : undefined"
          @blur="touched.title = true"
        />
        <p v-if="errorFor('title')" id="f-title-error" class="error mono">{{ errorFor('title') }}</p>
      </div>

      <div class="field">
        <label for="f-summary">
          What learners do
          <span class="counter mono">{{ form.summary.length }} characters</span>
        </label>
        <textarea
          id="f-summary"
          v-model="form.summary"
          :aria-invalid="Boolean(errorFor('summary'))"
          :aria-describedby="errorFor('summary') ? 'f-summary-error' : undefined"
          @blur="touched.summary = true"
        ></textarea>
        <p v-if="errorFor('summary')" id="f-summary-error" class="error mono">
          {{ errorFor('summary') }}
        </p>
      </div>

      <div class="row">
        <div class="field">
          <label for="f-topic">Topic</label>
          <select
            id="f-topic"
            v-model="form.topic"
            :aria-invalid="Boolean(errorFor('topic'))"
            @blur="touched.topic = true"
          >
            <option value="" disabled>Choose a topic</option>
            <option v-for="topic in topics" :key="topic" :value="topic">{{ topic }}</option>
          </select>
          <p v-if="errorFor('topic')" class="error mono">{{ errorFor('topic') }}</p>
        </div>

        <div class="field">
          <label for="f-level">Year level</label>
          <input
            id="f-level"
            v-model="form.level"
            type="number"
            min="1"
            max="12"
            :aria-invalid="Boolean(errorFor('level'))"
            @blur="touched.level = true"
          />
          <p v-if="errorFor('level')" class="error mono">{{ errorFor('level') }}</p>
        </div>

        <div class="field">
          <label for="f-minutes">Minutes</label>
          <input
            id="f-minutes"
            v-model="form.minutes"
            type="number"
            min="5"
            max="240"
            :aria-invalid="Boolean(errorFor('minutes'))"
            @blur="touched.minutes = true"
          />
          <p v-if="errorFor('minutes')" class="error mono">{{ errorFor('minutes') }}</p>
        </div>
      </div>

      <div class="field">
        <label for="f-email">Your email</label>
        <input
          id="f-email"
          v-model="form.email"
          type="email"
          :aria-invalid="Boolean(errorFor('email'))"
          :aria-describedby="errorFor('email') ? 'f-email-error' : undefined"
          @blur="touched.email = true"
        />
        <p v-if="errorFor('email')" id="f-email-error" class="error mono">{{ errorFor('email') }}</p>
      </div>

      <div class="actions">
        <button class="btn" type="submit">Add to the library</button>
        <button class="btn btn--quiet" type="button" @click="reset">Start over</button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.form-block {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 1.5rem;
  margin-top: 3rem;
}

.field {
  margin-bottom: 1.25rem;
}

.counter {
  float: right;
  color: var(--ink-faint);
  font-size: 0.68rem;
}

.error {
  margin: 0.35rem 0 0;
  color: var(--ember);
  font-size: 0.72rem;
  text-transform: none;
  letter-spacing: 0.02em;
}

.banner {
  border-left: 3px solid var(--moss);
  background: var(--paper);
  padding: 0.75rem 1rem;
  border-radius: var(--radius);
}

.banner--error {
  border-left-color: var(--ember);
  background: var(--warn-bg);
}

.row {
  display: grid;
  gap: 0 1rem;
  grid-template-columns: 1fr;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  border-top: 1px solid var(--line);
  padding-top: 1.15rem;
}

@media (min-width: 576px) {
  .row {
    grid-template-columns: 2fr 1fr 1fr;
  }
}

@media (min-width: 992px) {
  .form-block {
    padding: 2rem;
  }
}
</style>
