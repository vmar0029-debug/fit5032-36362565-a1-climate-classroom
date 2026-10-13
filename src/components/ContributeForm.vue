<script setup>
import { computed, reactive, ref } from 'vue'
import { suggestLesson } from '@/services/cloud'

const props = defineProps({
  saving: { type: Boolean, default: false }
})

const emit = defineEmits(['add'])

const form = reactive({
  title: '',
  summary: '',
  topic: '',
  level: '',
  minutes: ''
})

const topics = ['Climate science', 'Water', 'Energy', 'Biodiversity', 'Waste']

const touched = reactive({})
const submitted = ref(false)
const saved = ref('')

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

  return found
})

const isValid = computed(() => Object.keys(errors.value).length === 0)

// ------------------------------------------------- Gemini lesson helper --
// Gemini drafts a summary and three discussion questions from the title,
// topic, year and time. Nothing is used until the educator chooses to, and
// they can edit the summary afterwards (BR F.1).

const helper = reactive({ busy: false, error: '', suggestion: null, used: false })
const questions = ref([]) // [{ text, keep }]

/** The helper needs these four, so it can say exactly what is missing. */
const helperMissing = computed(() =>
  ['title', 'topic', 'level', 'minutes'].filter((field) => errors.value[field])
)
const FIELD_NAMES = { title: 'a title', topic: 'a topic', level: 'a year level', minutes: 'the minutes' }

async function askHelper() {
  helper.error = ''
  if (helperMissing.value.length) {
    helperMissing.value.forEach((field) => { touched[field] = true })
    const names = helperMissing.value.map((f) => FIELD_NAMES[f])
    helper.error = `Add ${names.join(', ').replace(/, ([^,]*)$/, ' and $1')} first, then try again.`
    return
  }
  helper.busy = true
  helper.suggestion = null
  helper.used = false
  try {
    const result = await suggestLesson({
      title: form.title.trim(),
      topic: form.topic,
      level: Number(form.level),
      minutes: Number(form.minutes)
    })
    helper.suggestion = result
    questions.value = (result.questions || []).map((text) => ({ text, keep: true }))
  } catch (error) {
    helper.error = error.message
  } finally {
    helper.busy = false
  }
}

function useSuggestion() {
  form.summary = helper.suggestion.summary
  touched.summary = true
  helper.used = true
}

function clearHelper() {
  Object.assign(helper, { busy: false, error: '', suggestion: null, used: false })
  questions.value = []
}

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
    questions: questions.value.filter((q) => q.keep).map((q) => q.text),
    contributor: 'You'
  })

  saved.value = form.title.trim()
  reset()
}

function reset() {
  Object.assign(form, { title: '', summary: '', topic: '', level: '', minutes: '' })
  for (const key of Object.keys(touched)) delete touched[key]
  submitted.value = false
  clearHelper()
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

        <div class="helper">
          <div class="helper__bar">
            <button
              class="btn btn--quiet helper__btn"
              type="button"
              :disabled="helper.busy"
              aria-describedby="helper-hint"
              @click="askHelper"
            >
              <span aria-hidden="true">✦</span>
              {{ helper.busy ? 'Asking Gemini...' : helper.suggestion ? 'Try another suggestion' : 'Draft with Gemini' }}
            </button>
            <span id="helper-hint" class="helper__hint">
              Gemini can draft a summary and three discussion questions from the details above, for you to check.
            </span>
          </div>

          <div aria-live="polite">
            <p v-if="helper.error" class="error mono helper__error">{{ helper.error }}</p>

            <div v-if="helper.suggestion" class="helper__card">
              <p class="helper__label mono">Suggested summary</p>
              <p class="helper__summary">{{ helper.suggestion.summary }}</p>
              <button v-if="!helper.used" class="btn helper__use" type="button" @click="useSuggestion">
                Use this summary
              </button>
              <p v-else class="helper__done mono" role="status">Added above. You can still edit it.</p>

              <fieldset v-if="questions.length" class="helper__questions">
                <legend class="helper__label mono">Discussion questions to include</legend>
                <label v-for="(q, i) in questions" :key="i" class="helper__q">
                  <input v-model="q.keep" type="checkbox" />
                  <span>{{ q.text }}</span>
                </label>
              </fieldset>
              <p class="helper__note">Gemini can make mistakes. Read it through before you share.</p>
            </div>
          </div>
        </div>
      </div>

      <div class="actions">
        <button class="btn" type="submit" :disabled="saving">
          {{ saving ? 'Saving...' : 'Add to the library' }}
        </button>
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

.helper {
  margin-top: 0.75rem;
}

.helper__bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.9rem;
}

.helper__btn {
  border: 1px solid var(--line);
}

.helper__hint {
  flex: 1 1 16rem;
  color: var(--ink-soft);
  font-size: 0.85rem;
}

.helper__error {
  margin-top: 0.6rem;
}

.helper__card {
  margin-top: 0.8rem;
  border: 1px solid var(--line);
  border-left: 3px solid var(--sky);
  border-radius: var(--radius);
  background: var(--paper);
  padding: 0.9rem 1rem;
}

.helper__label {
  margin: 0 0 0.35rem;
  font-size: 0.7rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-soft);
}

.helper__summary {
  margin: 0 0 0.75rem;
}

.helper__done {
  margin: 0;
  font-size: 0.75rem;
  color: var(--moss);
}

.helper__questions {
  border: 0;
  padding: 0;
  margin: 1rem 0 0;
}

.helper__q {
  display: flex;
  gap: 0.55rem;
  align-items: flex-start;
  margin: 0.35rem 0;
  font-weight: 400;
}

.helper__q input {
  margin-top: 0.3rem;
  width: auto;
}

.helper__note {
  margin: 0.8rem 0 0;
  font-size: 0.8rem;
  color: var(--ink-soft);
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
