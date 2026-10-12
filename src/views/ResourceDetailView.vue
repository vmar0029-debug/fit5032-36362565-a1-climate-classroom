<script setup>
import { computed, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import StarRating from '@/components/StarRating.vue'
import { useLibrary } from '@/composables/useLibrary'
import { useRatings } from '@/composables/useRatings'
import { useAuth } from '@/composables/useAuth'
import { useSaves } from '@/composables/useSaves'
import { formatDate, toMillis } from '@/services/display'

const props = defineProps({ id: { type: String, required: true } })

const router = useRouter()
const { state, findById, removeResource } = useLibrary()
const { aggregate, forResource, ratingBy, rate, removeRating } = useRatings()
const { currentUser, isAuthenticated, can } = useAuth()
const { isSaved, toggleSave } = useSaves()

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

// Pre-fill the form when the visitor has already rated this resource, so the
// action reads as editing rather than adding a second rating.
watch(
  myRating,
  (value) => {
    draft.value = value
      ? { score: value.score, comment: value.comment }
      : { score: 0, comment: '' }
  },
  { immediate: true }
)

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

async function submit() {
  touched.value = true
  saved.value = false
  if (!canSubmit.value) return

  saving.value = true
  await rate({
    resourceId: props.id,
    userId: currentUser.value.id,
    userName: currentUser.value.name,
    score: draft.value.score,
    comment: draft.value.comment
  })
  saving.value = false
  saved.value = true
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

          <div v-if="can('resource.save')" class="actions">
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
            <p v-if="saveError" class="error mono" role="alert">{{ saveError }}</p>
          </div>
          <p v-else-if="!isAuthenticated" class="actions actions--hint">
            <RouterLink :to="{ name: 'login', query: { redirect: `/resource/${id}` } }">Sign in</RouterLink>
            to save this activity for later.
          </p>

          <section class="block">
            <h2>What people said about it</h2>

            <ul v-if="reviews.length" class="reviews">
              <li v-for="review in reviews" :key="review.id" class="review">
                <div class="review__head">
                  <strong>{{ review.userName }}</strong>
                  <StarRating :model-value="review.score" readonly size="small" />
                </div>
                <p v-if="review.comment" class="review__body">{{ review.comment }}</p>
                <p class="review__date mono">{{ formatDate(review.createdAt) }}</p>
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
            <h2>{{ myRating ? 'Update your rating' : 'Rate this resource' }}</h2>

            <template v-if="can('resource.rate')">
              <p v-if="saved" class="banner">
                Saved. Your rating is counted in the average above.
              </p>

              <form novalidate @submit.prevent="submit">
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

                <button class="btn" type="submit" :disabled="saving">
                  {{ saving ? 'Saving...' : myRating ? 'Update rating' : 'Post rating' }}
                </button>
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

.actions__link {
  color: var(--sky);
  font-weight: 700;
  font-size: 0.9rem;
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
