<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import StarRating from '@/components/StarRating.vue'
import { useLibrary } from '@/composables/useLibrary'
import { useRatings } from '@/composables/useRatings'
import { useAuth } from '@/composables/useAuth'
import { useSaves } from '@/composables/useSaves'
import { formatDate, toMillis } from '@/services/display'
import { emailResourcePdf } from '@/services/cloud'

const props = defineProps({ id: { type: String, required: true } })

const router = useRouter()
const route = useRoute()
const { state, findById, removeResource } = useLibrary()
const { aggregate, forResource, ratingBy, rate, removeRating } = useRatings()
const { currentUser, isAuthenticated, can } = useAuth()
const { isSaved, toggleSave } = useSaves()

/* ------------------------------------------------- email me a PDF (D.2) -- */
// A Cloud Function builds a one page PDF of this resource and emails it,
// as an attachment, to the signed in person's own address.
const pdfMail = ref({ busy: false, ok: '', error: '' })

async function onEmailPdf() {
  pdfMail.value = { busy: true, ok: '', error: '' }
  try {
    const out = await emailResourcePdf(props.id)
    pdfMail.value = { busy: false, error: '', ok: `Sent. Check ${currentUser.value?.email || 'your inbox'} for ${out.filename || 'the PDF'}.` }
  } catch (err) {
    pdfMail.value = { busy: false, ok: '', error: err.message }
  }
}

/* ------------------------------------------------------ save for later -- */

const saveBusy = ref(false)
const saveError = ref('')
const savedHere = computed(() => isSaved(props.id))

async function onToggleSave() {
  saveBusy.value = true
  saveError.value = ''
  try {
    await toggleSave(props.id, currentUser.value.id)
  } catch (err) {
    saveError.value = err.message
  } finally {
    saveBusy.value = false
  }
}

/* ------------------------------------------- coordinator moderation -- */

const canModerate = computed(() => can('resource.manage'))
const confirmRemove = ref(false)
const removing = ref(false)
const modError = ref('')
const confirmReview = ref('')

async function removeThis() {
  if (!confirmRemove.value) {
    confirmRemove.value = true
    return
  }
  removing.value = true
  modError.value = ''
  try {
    const title = resource.value.title
    const cleared = await removeResource(props.id)
    router.push({
      name: 'library',
      query: { removed: title, ratings: String(cleared.ratings) }
    })
  } catch (err) {
    modError.value = `Could not remove: ${err.message}`
    removing.value = false
    confirmRemove.value = false
  }
}

async function removeReview(review) {
  if (confirmReview.value !== review.id) {
    confirmReview.value = review.id
    return
  }
  confirmReview.value = ''
  modError.value = ''
  try {
    await removeRating(review.id)
  } catch (err) {
    modError.value = `Could not remove that rating: ${err.message}`
  }
}

const resource = computed(() => findById(props.id))
const score = computed(() => aggregate(props.id))
const reviews = computed(() =>
  [...forResource(props.id)].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt))
)

/** People never rate their own activity, so the averages stay honest. */
const isOwn = computed(
  () => Boolean(currentUser.value && resource.value?.contributorId === currentUser.value.id)
)

const myRating = computed(() =>
  currentUser.value ? ratingBy(props.id, currentUser.value.id) : null
)

const draft = ref({ score: 0, comment: '' })
const touched = ref(false)
const saved = ref(false)

/**
 * Once someone has rated, the form is replaced by a short summary of their
 * rating. It only comes back when they choose Edit. The dashboard's Edit link
 * arrives with ?edit=1 and opens it straight away.
 */
const editing = ref(false)
const showForm = computed(() => !myRating.value || editing.value)

function fillDraft(value) {
  draft.value = value
    ? { score: value.score, comment: value.comment }
    : { score: 0, comment: '' }
}

watch(myRating, (value) => fillDraft(value), { immediate: true })

watch(
  () => [route.query.edit, myRating.value?.id],
  ([wantEdit, ratingId]) => {
    if (wantEdit && ratingId && !editing.value) {
      editing.value = true
      // Runs after setup has finished, so everything editMine uses exists.
      nextTick(editMine)
    }
  },
  { immediate: true }
)

function cancelEdit() {
  editing.value = false
  touched.value = false
  fillDraft(myRating.value)
}

const scoreError = computed(() =>
  draft.value.score < 1 ? 'Choose a rating from one to five stars.' : ''
)

const commentError = computed(() => {
  const length = draft.value.comment.trim().length
  if (length === 0) return ''
  if (length < 15) return `Write at least 15 characters, or leave it blank. You have ${length}.`
  if (length > 300) return `Keep it to 300 characters. You have ${length}.`
  return ''
})

const canSubmit = computed(() => !scoreError.value && !commentError.value)

const saving = ref(false)

const rateMessage = ref('') // shown after saving or deleting
const rateError = ref('')

async function submit() {
  touched.value = true
  saved.value = false
  rateMessage.value = ''
  rateError.value = ''
  if (!canSubmit.value) return

  saving.value = true
  const wasEdit = Boolean(myRating.value)
  try {
    await rate({
      resourceId: props.id,
      userId: currentUser.value.id,
      userName: currentUser.value.name,
      score: draft.value.score,
      comment: draft.value.comment,
      existing: myRating.value
    })
    saved.value = true
    editing.value = false
    touched.value = false
    rateMessage.value = wasEdit
      ? 'Your rating has been updated.'
      : 'Thanks, your rating has been posted.'
  } catch (err) {
    rateError.value = `Could not save your rating: ${err.message}`
  } finally {
    saving.value = false
  }
}

/* People can edit and delete their own rating. */
const confirmDeleteMine = ref(false)

function editMine() {
  editing.value = true
  rateMessage.value = ''
  fillDraft(myRating.value)
  // Wait for the form to render before moving to it.
  setTimeout(() => {
    document.getElementById('rate-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    document.getElementById('comment')?.focus({ preventScroll: true })
  }, 60)
}

async function deleteMine() {
  if (!myRating.value) return
  if (!confirmDeleteMine.value) {
    confirmDeleteMine.value = true
    return
  }
  confirmDeleteMine.value = false
  rateError.value = ''
  try {
    await removeRating(myRating.value.id)
    editing.value = false
    touched.value = false
    saved.value = false
    rateMessage.value = 'Your rating has been deleted.'
  } catch (err) {
    rateError.value = `Could not delete your rating: ${err.message}`
  }
}


/** Width of each bar in the breakdown, relative to the most common score. */
function barWidth(count) {
  const peak = Math.max(...score.value.breakdown, 1)
  return `${(count / peak) * 100}%`
}
</script>

<template>
  <div class="page shell">
    <p v-if="state.status !== 'ready'" class="mono">Loading...</p>

    <div v-else-if="!resource" class="missing">
      <h1>That resource is not in the library</h1>
      <p class="lede">It may have been removed, or the link may be wrong.</p>
      <RouterLink class="btn" to="/">Back to the library</RouterLink>
    </div>

    <template v-else>
      <RouterLink to="/" class="back mono">&larr; All resources</RouterLink>

      <div class="detail">
        <article>
          <p class="eyebrow mono">{{ resource.topic }}</p>
          <h1>{{ resource.title }}</h1>
          <p class="lede">{{ resource.summary }}</p>

          <dl class="facts">
            <div>
              <dt class="mono">Year level</dt>
              <dd>{{ resource.level }}</dd>
            </div>
            <div>
              <dt class="mono">Time needed</dt>
              <dd>{{ resource.minutes }} minutes</dd>
            </div>
            <div>
              <dt class="mono">Contributed by</dt>
              <dd>{{ resource.contributor }}</dd>
            </div>
          </dl>

          <section v-if="resource.questions && resource.questions.length" class="questions">
            <h2>Discussion questions</h2>
            <ol>
              <li v-for="(q, i) in resource.questions" :key="i">{{ q }}</li>
            </ol>
          </section>

          <div v-if="isAuthenticated" class="actions">
            <template v-if="can('resource.save')">
              <button
                class="btn"
                :class="{ 'btn--quiet': savedHere }"
                type="button"
                :aria-pressed="savedHere"
                :disabled="saveBusy"
                @click="onToggleSave"
              >
                {{ savedHere ? 'Saved for later ✓' : 'Save for later' }}
              </button>
              <RouterLink v-if="savedHere" to="/dashboard" class="actions__link">See my saved list</RouterLink>
            </template>
            <button
              class="btn btn--quiet btn--outline"
              type="button"
              :disabled="pdfMail.busy"
              @click="onEmailPdf"
            >
              {{ pdfMail.busy ? 'Sending...' : 'Email me this as a PDF' }}
            </button>
            <p v-if="saveError" class="error mono actions__msg" role="alert">{{ saveError }}</p>
            <p v-if="pdfMail.error" class="error mono actions__msg" role="alert">{{ pdfMail.error }}</p>
            <p v-if="pdfMail.ok" class="ok-msg actions__msg" role="status">{{ pdfMail.ok }}</p>
          </div>
          <p v-else class="actions actions--hint">
            <RouterLink :to="{ name: 'login', query: { redirect: `/resource/${id}` } }">Sign in</RouterLink>
            to save this activity for later.
          </p>

          <section class="block">
            <h2>What people said about it</h2>

            <ul v-if="reviews.length" class="reviews">
              <li
                v-for="review in reviews"
                :key="review.id"
                class="review"
                :class="{ 'review--mine': myRating && review.id === myRating.id }"
              >
                <div class="review__head">
                  <strong>
                    {{ review.userName }}
                    <span v-if="myRating && review.id === myRating.id" class="badge badge--info review__you">You</span>
                  </strong>
                  <StarRating :model-value="review.score" readonly size="small" />
                </div>
                <p v-if="review.comment" class="review__body">{{ review.comment }}</p>
                <p class="review__date mono">
                  {{ formatDate(review.createdAt) }}<template v-if="review.editedAt"> &middot; edited</template>
                </p>
                <div v-if="myRating && review.id === myRating.id" class="review__own">
                  <button type="button" class="review__action" @click="editMine">Edit</button>
                  <button
                    type="button"
                    class="review__action review__action--danger"
                    :aria-label="confirmDeleteMine ? 'Confirm deleting your rating' : 'Delete your rating'"
                    @click="deleteMine"
                  >
                    {{ confirmDeleteMine ? 'Click again to delete' : 'Delete' }}
                  </button>
                </div>
                <button
                  v-if="canModerate"
                  type="button"
                  class="review__remove"
                  :aria-label="confirmReview === review.id ? `Confirm removing the rating by ${review.userName}` : `Remove the rating by ${review.userName}`"
                  @click="removeReview(review)"
                >
                  {{ confirmReview === review.id ? 'Click again to remove' : 'Remove rating' }}
                </button>
              </li>
            </ul>

            <p v-else class="empty">No ratings yet.</p>
          </section>

          <section v-if="!can('ratings.moderate') && !isOwn" class="block panel">
            <h2>{{ !myRating ? 'Rate this resource' : editing ? 'Update your rating' : 'Your rating' }}</h2>

            <template v-if="can('resource.rate')">
              <p v-if="rateMessage" class="banner" role="status">{{ rateMessage }}</p>
              <p v-if="rateError" class="error" role="alert">{{ rateError }}</p>

              <div v-if="!showForm" class="my-rating">
                <div class="my-rating__score">
                  <StarRating :model-value="myRating.score" readonly label="Your rating" />
                  <span class="mono my-rating__date">
                    {{ formatDate(myRating.createdAt) }}<template v-if="myRating.editedAt"> &middot; edited</template>
                  </span>
                </div>
                <p v-if="myRating.comment" class="my-rating__comment">{{ myRating.comment }}</p>
                <div class="rate-actions">
                  <button type="button" class="btn" @click="editMine">Edit my rating</button>
                  <button type="button" class="btn btn--quiet rate-delete" @click="deleteMine">
                    {{ confirmDeleteMine ? 'Click again to delete' : 'Delete my rating' }}
                  </button>
                  <button
                    v-if="confirmDeleteMine"
                    type="button"
                    class="btn btn--quiet"
                    @click="confirmDeleteMine = false"
                  >
                    Cancel
                  </button>
                </div>
              </div>

              <form v-else id="rate-form" novalidate @submit.prevent="submit">
                <div class="field">
                  <label id="rating-label">How well did it work?</label>
                  <StarRating
                    v-model="draft.score"
                    size="large"
                    label="How well did it work?"
                    @update:model-value="touched = true"
                  />
                  <p v-if="touched && scoreError" class="error mono">{{ scoreError }}</p>
                </div>

                <div class="field">
                  <label for="comment">
                    A note for others
                    <span class="counter mono">{{ draft.comment.length }} / 300</span>
                  </label>
                  <textarea
                    id="comment"
                    v-model="draft.comment"
                    :aria-invalid="Boolean(touched && commentError)"
                    :aria-describedby="touched && commentError ? 'comment-error' : undefined"
                    placeholder="Optional. What actually happened when you ran it?"
                    @blur="touched = true"
                  ></textarea>
                  <p v-if="touched && commentError" id="comment-error" class="error mono">
                    {{ commentError }}
                  </p>
                </div>

                <div class="rate-actions">
                  <button class="btn" type="submit" :disabled="saving">
                    {{ saving ? 'Saving...' : myRating ? 'Update rating' : 'Post rating' }}
                  </button>
                  <button v-if="editing" type="button" class="btn btn--quiet" @click="cancelEdit">
                    Cancel
                  </button>
                </div>
              </form>
            </template>

            <p v-else-if="!isAuthenticated" class="empty">
              <RouterLink :to="{ name: 'login', query: { redirect: `/resource/${id}` } }">Sign in</RouterLink>
              to rate this resource.
            </p>
          </section>
        </article>

        <aside class="aside">
          <div class="panel">
            <h2 class="aside__title mono">Aggregate rating</h2>

            <div class="aggregate">
              <span class="aggregate__value">{{ score.count ? score.average : '—' }}</span>
              <StarRating :model-value="score.average" readonly />
              <span class="aggregate__count mono">
                {{ score.count }} {{ score.count === 1 ? 'rating' : 'ratings' }}
              </span>
            </div>

            <ul v-if="score.count" class="breakdown">
              <li v-for="n in [5, 4, 3, 2, 1]" :key="n" class="breakdown__row">
                <span class="mono breakdown__label">{{ n }}</span>
                <span class="breakdown__bar" aria-hidden="true">
                  <span :style="{ width: barWidth(score.breakdown[n - 1]) }"></span>
                </span>
                <span class="mono breakdown__count">{{ score.breakdown[n - 1] }}</span>
              </li>
            </ul>
          </div>

          <div v-if="canModerate" class="panel moderation">
            <button
              class="btn danger"
              type="button"
              :disabled="removing"
              @click="removeThis"
            >
              {{ removing ? 'Removing...' : confirmRemove ? 'Click again to remove for good' : 'Remove this resource' }}
            </button>
            <button v-if="confirmRemove && !removing" class="btn btn--quiet" type="button" @click="confirmRemove = false">
              Cancel
            </button>
            <p v-if="modError" class="error mono" role="alert">{{ modError }}</p>
          </div>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.page {
  padding-top: 2rem;
}

.back {
  display: inline-block;
  margin-bottom: 1.25rem;
  color: var(--ink-soft);
  text-decoration: none;
  font-size: 0.7rem;
}

.back:hover {
  color: var(--sky);
}

.eyebrow {
  color: var(--moss);
  font-size: 0.68rem;
  margin: 0 0 0.5rem;
}

.detail {
  display: grid;
  gap: 2rem;
  align-items: start;
}

.facts {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1rem;
  border-top: 1px solid var(--line);
  border-bottom: 1px solid var(--line);
  padding: 1rem 0;
  margin: 1.5rem 0 0;
}

.facts dt {
  font-size: 0.62rem;
  color: var(--ink-faint);
  margin-bottom: 0.2rem;
}

.facts dd {
  margin: 0;
  font-size: 0.95rem;
}

.block {
  margin-top: 2.25rem;
}

.block h2 {
  font-size: 1.15rem;
}

.panel {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 1.25rem;
}

.reviews {
  list-style: none;
  padding: 0;
  margin: 1rem 0 0;
}

.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.6rem 1rem;
  margin: 0 0 1.5rem;
}

.actions--hint {
  color: var(--ink-soft);
  font-size: 0.92rem;
  display: block;
}

.actions__msg {
  flex-basis: 100%;
  margin: 0;
}

.ok-msg {
  color: var(--moss);
  font-weight: 600;
  font-size: 0.9rem;
}

.btn--outline {
  border: 1px solid var(--line);
}

.questions {
  margin: 0 0 1.5rem;
  border-left: 3px solid var(--sky);
  padding: 0.25rem 0 0.25rem 1rem;
}

.questions h2 {
  font-size: 1.05rem;
  margin: 0 0 0.5rem;
}

.questions ol {
  margin: 0;
  padding-left: 1.2rem;
}

.questions li {
  margin: 0.3rem 0;
}

.actions__link {
  color: var(--sky);
  font-weight: 700;
  font-size: 0.9rem;
}

.review--mine {
  background: color-mix(in srgb, var(--sky) 5%, transparent);
  border-radius: var(--radius);
  padding-left: 0.75rem;
  padding-right: 0.75rem;
}

.review__you {
  margin-left: 0.4rem;
  vertical-align: middle;
}

.review__own {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.4rem;
}

.review__action {
  padding: 0.25rem 0.7rem;
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--sky);
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  cursor: pointer;
}

.review__action:hover {
  border-color: var(--sky);
}

.review__action--danger {
  color: var(--ember);
}

.review__action--danger:hover {
  border-color: var(--ember);
}

.my-rating__score {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.my-rating__date {
  font-size: 0.62rem;
  color: var(--ink-faint);
}

.my-rating__comment {
  margin: 0.6rem 0 1rem;
  color: var(--ink-soft);
}

.rate-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
}

.rate-delete {
  color: var(--ember);
}

.review__remove {
  margin-top: 0.4rem;
  padding: 0.2rem 0.55rem;
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.75rem;
  color: var(--ember);
  background: transparent;
  border: 1px solid color-mix(in srgb, var(--ember) 40%, transparent);
  border-radius: var(--radius);
  cursor: pointer;
}

.review__remove:hover {
  background: var(--warn-bg);
}

.moderation {
  margin-top: 1rem;
  padding: 1.1rem;
  border-color: color-mix(in srgb, var(--ember) 35%, var(--line));
}

.moderation .btn {
  margin: 0.25rem 0.4rem 0 0;
}

.danger {
  background: var(--ember);
  border-color: var(--ember);
}

.danger:hover {
  background: #8f3622;
  border-color: #8f3622;
}

.review {
  border-top: 1px solid var(--line);
  padding: 0.9rem 0;
}

.review__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.review__body {
  margin: 0.35rem 0 0.3rem;
  color: var(--ink-soft);
}

.review__date {
  margin: 0;
  font-size: 0.62rem;
  color: var(--ink-faint);
}

.empty {
  color: var(--ink-faint);
  font-style: italic;
}

.banner {
  border-left: 3px solid var(--moss);
  background: var(--paper);
  padding: 0.7rem 0.9rem;
  border-radius: var(--radius);
}

.field {
  margin-bottom: 1.25rem;
}

.counter {
  float: right;
  color: var(--ink-faint);
  font-size: 0.65rem;
}

.error {
  margin: 0.35rem 0 0;
  color: var(--ember);
  font-size: 0.72rem;
  text-transform: none;
  letter-spacing: 0.02em;
}

.aside__title {
  font-size: 0.65rem;
  color: var(--ink-faint);
  margin: 0 0 1rem;
}

.aggregate {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  padding-bottom: 1rem;
  border-bottom: 1px solid var(--line);
}

.aggregate__value {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-weight: 700;
  font-size: 2.4rem;
  line-height: 1;
  letter-spacing: -0.03em;
}

.aggregate__count {
  font-size: 0.62rem;
  color: var(--ink-faint);
}

.breakdown {
  list-style: none;
  padding: 1rem 0 0;
  margin: 0;
}

.breakdown__row {
  display: grid;
  grid-template-columns: 1rem 1fr 1.5rem;
  align-items: center;
  gap: 0.5rem;
  margin-bottom: 0.35rem;
}

.breakdown__label,
.breakdown__count {
  font-size: 0.65rem;
  color: var(--ink-faint);
}

.breakdown__count {
  text-align: right;
}

.breakdown__bar {
  display: block;
  height: 7px;
  background: var(--paper);
  border: 1px solid var(--line);
}

.breakdown__bar > span {
  display: block;
  height: 100%;
  background: var(--moss);
}

@media (min-width: 992px) {
  .detail {
    grid-template-columns: minmax(0, 1fr) 18rem;
    gap: 3rem;
  }

  .aside {
    position: sticky;
    top: 6rem;
  }
}
</style>
