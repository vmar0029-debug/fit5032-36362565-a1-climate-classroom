<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { collection, onSnapshot } from 'firebase/firestore'
import { COLLECTIONS, db } from '@/services/firebase'
import DataTable from '@/components/DataTable.vue'
import ExportButtons from '@/components/ExportButtons.vue'
import BarChart from '@/components/BarChart.vue'
import StarRating from '@/components/StarRating.vue'
import { useLibrary } from '@/composables/useLibrary'
import { useRatings } from '@/composables/useRatings'
import { useAuth, ROLES } from '@/composables/useAuth'
import { avatarTone, formatDate, initials, topicColour } from '@/services/display'
import { useTrips } from '@/composables/useTrips'
import { TRAVEL_MODES } from '@/services/geo'
import { deleteAccount, emailResourcePdf } from '@/services/cloud'

const { resources, state: libraryState, removeResource } = useLibrary()
const { all: ratings, aggregate, summary, removeRating } = useRatings()
const { currentUser, allUsers, can, setRole } = useAuth()

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'resources', label: 'Resources' },
  { id: 'ratings', label: 'Ratings' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'trips', label: 'Trips' },
  { id: 'emails', label: 'Emails' }
]

const tab = ref('overview')

/**
 * Keyboard support for the tabs, following the WAI-ARIA tabs pattern: only
 * the active tab is in the Tab order, and the arrow keys, Home and End move
 * between tabs (WCAG 2.1.1).
 */
function onTabKey(event) {
  const ids = TABS.map((t) => t.id)
  const at = ids.indexOf(tab.value)
  const next = {
    ArrowRight: (at + 1) % ids.length,
    ArrowLeft: (at - 1 + ids.length) % ids.length,
    Home: 0,
    End: ids.length - 1
  }[event.key]
  if (next === undefined) return
  event.preventDefault()
  tab.value = ids[next]
  document.getElementById(`tab-${ids[next]}`)?.focus()
}

/**
 * Clicking a tab also puts keyboard focus on it. Safari does not focus a
 * button when it is clicked, so without this the arrow keys would do nothing
 * after choosing a tab with the mouse.
 */
function selectTab(id) {
  tab.value = id
  document.getElementById(`tab-${id}`)?.focus()
}
const notice = ref(null)
const confirming = ref(null)
const roles = Object.values(ROLES)

const { allTrips, watchAll } = useTrips()
onMounted(() => { if (can('trips.view')) watchAll() })

/* Topic alert emails sent by the notifySubscribers Cloud Function. */
const emailLog = ref([])
let stopEmailLog = null
onMounted(() => {
  if (!can('admin.view')) return
  stopEmailLog = onSnapshot(collection(db, COLLECTIONS.emailLog), (snapshot) => {
    emailLog.value = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
  })
})
onBeforeUnmount(() => stopEmailLog?.())

const STATUS_LABEL = { sent: 'Sent', partial: 'Some failed', failed: 'Failed', 'no-subscribers': 'No subscribers' }
const TYPE_LABEL = { 'topic-alert': 'Topic alert', 'resource-pdf': 'PDF attachment' }
const emailRows = computed(() =>
  emailLog.value.map((e) => ({
    id: e.id,
    createdAt: e.createdAt,
    type: TYPE_LABEL[e.type] || e.type || 'Email',
    sentBy: e.type === 'resource-pdf' ? `${e.sentBy || 'Someone'}${e.self ? ' (to self)' : ''}` : 'Automatic',
    title: e.title,
    topic: e.topic,
    recipients: e.recipients ?? 0,
    sent: e.sent ?? 0,
    failed: e.failed ?? 0,
    status: STATUS_LABEL[e.status] || e.status,
    error: e.error || ''
  }))
)
const emailColumns = [
  { key: 'createdAt', label: 'When', type: 'date', width: '12%', format: (v) => formatDate(v) },
  { key: 'type', label: 'Type', width: '11%' },
  { key: 'title', label: 'Resource', width: '19%' },
  { key: 'topic', label: 'Topic', width: '10%' },
  { key: 'sentBy', label: 'Sent by', width: '12%' },
  { key: 'recipients', label: 'To', type: 'number', width: '6%' },
  { key: 'sent', label: 'Sent', type: 'number', width: '6%' },
  { key: 'failed', label: 'Failed', type: 'number', width: '6%' },
  { key: 'status', label: 'Status', width: '9%' },
  { key: 'error', label: 'Reason', width: '9%' }
]

// ---------------------------------------------------------------- headline --

const metrics = computed(() => ({
  resources: resources.value.length,
  accounts: allUsers.value.length,
  ratings: summary.value.count,
  average: summary.value.average || 0
}))

// ------------------------------------------------------------------ charts --

/** Resources per topic, so thin areas of the library are visible at a glance. */
const byTopic = computed(() => {
  const counts = new Map()
  resources.value.forEach((r) => counts.set(r.topic, (counts.get(r.topic) || 0) + 1))
  return [...counts.entries()]
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value)
})

/** How the scores are spread, not just their mean. An average of 4 made of
 *  4,4,4 is a different library from one made of 5,5,2. */
const scoreSpread = computed(() =>
  [1, 2, 3, 4, 5].map((score) => ({
    label: `${score}★`,
    value: summary.value.distribution?.[score - 1] || 0
  }))
)

/** Year levels grouped into the bands schools actually plan around. */
const byBand = computed(() => {
  const bands = [
    { label: 'Years 1–3', min: 1, max: 3 },
    { label: 'Years 4–6', min: 4, max: 6 },
    { label: 'Years 7–9', min: 7, max: 9 },
    { label: 'Years 10–12', min: 10, max: 12 }
  ]
  return bands.map((band) => ({
    label: band.label,
    value: resources.value.filter((r) => r.level >= band.min && r.level <= band.max).length
  }))
})

// ---------------------------------------------------------------- insights --

/**
 * Observations rather than numbers.
 *
 * Each one answers "so what" about a figure already on the page: where the
 * library is thin, what nobody has rated, whether one person is carrying the
 * contributions. These are the things a coordinator would otherwise have to
 * work out by reading the tables.
 */
const insights = computed(() => {
  const list = []
  const total = resources.value.length
  if (total === 0) return list

  // Where the library is thinnest.
  const thin = [...byTopic.value].sort((a, b) => a.value - b.value)[0]
  if (thin) {
    list.push({
      tone: 'info',
      text: `${thin.topic || thin.label} is the thinnest topic with ${thin.value} ${thin.value === 1 ? 'resource' : 'resources'}. New contributions would help most here.`
    })
  }

  // Resources nobody has rated yet.
  const unrated = resources.value.filter((r) => aggregate(r.id).count === 0)
  if (unrated.length > 0) {
    list.push({
      tone: 'warn',
      text: `${unrated.length} of ${total} resources have no ratings yet, so their quality is unknown.`
    })
  }

  // Age band with no coverage at all.
  const emptyBands = byBand.value.filter((b) => b.value === 0)
  if (emptyBands.length > 0) {
    list.push({
      tone: 'warn',
      text: `Nothing covers ${emptyBands.map((b) => b.label.toLowerCase()).join(' or ')}.`
    })
  }

  // One person carrying the library is a risk worth naming.
  const byPerson = new Map()
  resources.value.forEach((r) =>
    byPerson.set(r.contributor, (byPerson.get(r.contributor) || 0) + 1)
  )
  const top = [...byPerson.entries()].sort((a, b) => b[1] - a[1])[0]
  if (top && top[1] / total > 0.4) {
    list.push({
      tone: 'info',
      text: `${top[0]} contributed ${top[1]} of ${total} resources, which is most of the library.`
    })
  }

  // Time cost, because an hour-long activity is a different ask from ten minutes.
  const minutes = resources.value.map((r) => r.minutes)
  if (minutes.length > 0) {
    const long = minutes.filter((m) => m >= 120).length
    if (long > 0) {
      list.push({
        tone: 'info',
        text: `${long} ${long === 1 ? 'resource needs' : 'resources need'} two hours or more, so they will not fit a single lesson.`
      })
    }
  }

  return list
})

/** The three best and the ones struggling, so the dashboard points somewhere. */
const ranked = computed(() =>
  resources.value
    .map((r) => ({ ...r, score: aggregate(r.id) }))
    .filter((r) => r.score.count > 0)
    .sort((a, b) => b.score.average - a.score.average)
)

const bestRated = computed(() => ranked.value.slice(0, 3))
const needsAttention = computed(() =>
  [...ranked.value].reverse().filter((r) => r.score.average < 4).slice(0, 3)
)

// ------------------------------------------------------------------ tables --

const resourceRows = computed(() =>
  resources.value.map((item) => {
    const score = aggregate(item.id)
    return {
      id: item.id,
      title: item.title,
      topic: item.topic,
      level: item.level,
      minutes: item.minutes,
      contributor: item.contributor,
      rating: score.count ? score.average : 0,
      ratingCount: score.count,
      createdAt: item.createdAt
    }
  })
)

const ratingRows = computed(() =>
  ratings.value.map((item) => ({
    id: item.id,
    userName: item.userName,
    resource:
      resources.value.find((r) => String(r.id) === String(item.resourceId))?.title ||
      'Removed resource',
    resourceId: item.resourceId,
    score: item.score,
    comment: item.comment || '',
    createdAt: item.createdAt
  }))
)

const accountRows = computed(() =>
  allUsers.value.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: ROLES[user.role]?.label || user.role,
    roleId: user.role,
    contributed: resources.value.filter((r) => r.contributorId === user.id).length,
    rated: ratings.value.filter((r) => r.userId === user.id).length,
    createdAt: user.createdAt
  }))
)

const tripRows = computed(() =>
  allTrips.value.map((trip) => ({
    id: trip.id,
    tripDate: trip.tripDate || '',
    venueName: trip.venueName,
    userName: trip.userName,
    mode: TRAVEL_MODES.find((m) => m.id === trip.mode)?.label || trip.mode,
    distanceKm: trip.distanceKm,
    note: trip.note || ''
  }))
)

const tripColumns = [
  { key: 'tripDate', label: 'Date', type: 'date', width: '14%', format: (v) => v || 'Not set' },
  { key: 'venueName', label: 'Venue', width: '26%' },
  { key: 'userName', label: 'Educator', width: '16%' },
  { key: 'mode', label: 'Mode', width: '10%' },
  { key: 'distanceKm', label: 'Km', type: 'number', width: '8%' },
  { key: 'note', label: 'Note', width: '26%' }
]

const resourceColumns = [
  { key: 'title', label: 'Title', width: '24%' },
  { key: 'topic', label: 'Topic', width: '13%' },
  { key: 'level', label: 'Year', type: 'number', width: '6%' },
  { key: 'minutes', label: 'Minutes', type: 'number', width: '8%' },
  { key: 'contributor', label: 'Contributor', width: '15%' },
  { key: 'rating', label: 'Rating', type: 'number', width: '14%' },
  { key: 'createdAt', label: 'Added', type: 'date', width: '10%', format: (v) => formatDate(v) }
]

// The on screen table adds a Delete column at the end. Exports keep using
// resourceColumns, so CSV and PDF files do not get an empty Actions column.
const resourceTableColumns = [
  ...resourceColumns,
  { key: 'actions', label: 'Actions', sortable: false, searchable: false, width: '10%' }
]

const ratingColumns = [
  { key: 'userName', label: 'Person', width: '16%' },
  { key: 'resource', label: 'Resource', width: '24%' },
  { key: 'score', label: 'Score', type: 'number', width: '8%' },
  { key: 'comment', label: 'Comment', width: '36%' },
  { key: 'createdAt', label: 'Posted', type: 'date', width: '16%', format: (v) => formatDate(v) }
]

const accountColumns = [
  { key: 'name', label: 'Name', width: '22%' },
  { key: 'email', label: 'Email', width: '26%' },
  { key: 'role', label: 'Role', width: '18%' },
  { key: 'contributed', label: 'Shared', type: 'number', width: '9%' },
  { key: 'rated', label: 'Rated', type: 'number', width: '9%' },
  { key: 'createdAt', label: 'Joined', type: 'date', width: '16%', format: (v) => formatDate(v) }
]

// Same idea for accounts: the Delete button is on screen only.
const accountTableColumns = [
  ...accountColumns,
  { key: 'actions', label: 'Actions', sortable: false, searchable: false, width: '12%' }
]

// ----------------------------------------------- email a PDF (BR D.2) --
// A coordinator can send any resource, as a PDF attachment, to an account
// holder or to any other address (for example a school that has no account).

const mailDialog = ref(null)
const mail = ref({ row: null, pick: '', email: '', name: '', note: '', busy: false, error: '' })
const NOTE_MAX = 500

/** Accounts first, sorted by name, so a coordinator can pick a person. */
const mailOptions = computed(() =>
  allUsers.value
    .filter((u) => u.email)
    .map((u) => ({ id: u.id, label: `${u.name} (${u.email})`, email: u.email, name: u.name }))
    .sort((a, b) => a.label.localeCompare(b.label))
)

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const mailTarget = computed(() => {
  if (mail.value.pick === 'other') return { email: mail.value.email.trim(), name: mail.value.name.trim() }
  return mailOptions.value.find((o) => o.id === mail.value.pick) || null
})
const mailProblem = computed(() => {
  if (!mail.value.pick) return 'Choose who to send it to.'
  if (!mailTarget.value || !EMAIL_PATTERN.test(mailTarget.value.email)) return 'Enter a valid email address.'
  if (mail.value.note.length > NOTE_MAX) return `Keep the note under ${NOTE_MAX} characters.`
  return ''
})
const mailTried = ref(false)

let mailOpener = null
function openMail(row) {
  mailOpener = document.activeElement
  mail.value = { row, pick: '', email: '', name: '', note: '', busy: false, error: '' }
  mailTried.value = false
  mailDialog.value?.showModal()
}

function closeMail() {
  mailDialog.value?.close()
}

/** Focus goes back to the button that opened the dialog (WCAG 2.4.3). */
function onMailClosed() {
  mailOpener?.focus?.()
  mailOpener = null
}

async function sendMail() {
  mailTried.value = true
  if (mailProblem.value) return
  mail.value.busy = true
  mail.value.error = ''
  try {
    const out = await emailResourcePdf(mail.value.row.id, {
      to: { email: mailTarget.value.email, name: mailTarget.value.name },
      note: mail.value.note.trim()
    })
    notice.value = { tone: 'ok', text: `Sent "${mail.value.row.title}" as ${out.filename || 'a PDF'} to ${out.to === 'you' ? 'your own inbox' : out.to}.` }
    closeMail()
  } catch (error) {
    mail.value.error = error.message
  } finally {
    mail.value.busy = false
  }
}

// ----------------------------------------------------------------- actions --

const confirmingRating = ref(null)

/** Moderation: take down a single rating that breaks the guidelines. */
async function removeOneRating(row) {
  if (!can('ratings.moderate')) return
  try {
    await removeRating(row.id)
    notice.value = { tone: 'ok', text: `Removed ${row.userName}'s rating of "${row.resource}".` }
  } catch (error) {
    notice.value = { tone: 'bad', text: error.message || 'That rating could not be removed.' }
  }
  confirmingRating.value = null
}

async function changeRole(row, event) {
  const next = event.target.value
  const ok = await setRole(row.id, next)
  notice.value = ok
    ? { tone: 'ok', text: `${row.name} is now a ${ROLES[next].label.toLowerCase()}.` }
    : { tone: 'bad', text: 'That role could not be changed. You cannot change your own role.' }
  if (!ok) event.target.value = row.roleId
}

/* Coordinators can delete an account (sign in and profile) through a Cloud Function. */
const confirmingUser = ref(null)
const deletingUser = ref(null)
async function removeAccount(row) {
  if (!can('users.manage') || row.id === currentUser.value.id) return
  deletingUser.value = row.id
  try {
    await deleteAccount(row.id)
    notice.value = { tone: 'ok', text: `Deleted the account for ${row.name}.` }
  } catch (error) {
    notice.value = { tone: 'bad', text: error.message || 'That account could not be deleted.' }
  }
  deletingUser.value = null
  confirmingUser.value = null
}

async function remove(row) {
  if (!can('resource.manage')) return
  try {
    const cleared = await removeResource(row.id)
    notice.value = {
      tone: 'ok',
      text: `Deleted "${row.title}" from the library${cleared.ratings ? `, with its ${cleared.ratings} ${cleared.ratings === 1 ? 'rating' : 'ratings'}` : ''}.`
    }
  } catch (error) {
    notice.value = { tone: 'bad', text: error.message || 'That resource could not be deleted.' }
  }
  confirming.value = null
}
</script>

<template>
  <div v-if="currentUser" class="page">
    <header class="hero">
      <div class="shell hero__inner">
        <div>
          <span class="badge badge--alert">
            <span class="badge__dot" aria-hidden="true"></span>
            Coordinator only
          </span>
          <h1 class="hero__title">Admin dashboard</h1>
        </div>

        <div class="hero__you panel">
          <span class="avatar" :class="`avatar--${avatarTone(currentUser.id)}`" aria-hidden="true">
            {{ initials(currentUser.name) }}
          </span>
          <span class="hero__whoami">
            <strong>{{ currentUser.name }}</strong>
            <span class="mono hero__email">{{ currentUser.email }}</span>
          </span>
        </div>
      </div>
    </header>

    <div class="shell body">
      <Transition name="slide">
        <p v-if="notice" class="notice" :class="`notice--${notice.tone}`" role="status">
          {{ notice.text }}
          <button class="notice__close" type="button" aria-label="Dismiss" @click="notice = null">
            &times;
          </button>
        </p>
      </Transition>

      <section class="metrics" aria-label="Platform totals">
        <div class="metric" style="--metric-accent: var(--moss)">
          <span class="metric__value">{{ metrics.resources }}</span>
          <span class="metric__label">resources</span>
        </div>
        <div class="metric" style="--metric-accent: var(--sky)">
          <span class="metric__value">{{ metrics.accounts }}</span>
          <span class="metric__label">accounts</span>
        </div>
        <div class="metric" style="--metric-accent: var(--ember)">
          <span class="metric__value">{{ metrics.ratings }}</span>
          <span class="metric__label">ratings</span>
        </div>
        <div class="metric" style="--metric-accent: var(--topic-energy)">
          <span class="metric__value">{{ metrics.average || '—' }}</span>
          <span class="metric__label">mean score</span>
        </div>
      </section>

      <div class="tabs" role="tablist" aria-label="Admin sections">
        <button
          v-for="item in TABS"
          :key="item.id"
          :id="`tab-${item.id}`"
          class="tab"
          :class="{ 'tab--on': tab === item.id }"
          type="button"
          role="tab"
          :aria-selected="tab === item.id"
          :aria-controls="`panel-${item.id}`"
          :tabindex="tab === item.id ? 0 : -1"
          @click="selectTab(item.id)"
          @keydown="onTabKey"
        >
          {{ item.label }}
        </button>
      </div>

      <!-- ------------------------------------------------------ overview -- -->
      <div
        v-show="tab === 'overview'"
        id="panel-overview"
        role="tabpanel"
        aria-labelledby="tab-overview"
      >
        <section v-if="insights.length" class="insights panel">
          <h2 class="insights__title mono">What stands out</h2>
          <ul class="insights__list">
            <li v-for="(item, index) in insights" :key="index" class="insight">
              <span class="insight__mark" :class="`insight__mark--${item.tone}`" aria-hidden="true"></span>
              {{ item.text }}
            </li>
          </ul>
        </section>

        <div class="charts">
          <BarChart
            title="Resources by topic"
            subtitle="Where the library is thick and where it is thin"
            :data="byTopic"
            value-label="Resources"
          />
          <BarChart
            title="Score distribution"
            subtitle="How ratings are spread, not just their mean"
            :data="scoreSpread"
            orientation="vertical"
            value-label="Ratings"
          />
          <BarChart
            title="Year level coverage"
            subtitle="Which school bands have something to teach"
            :data="byBand"
            value-label="Resources"
          />
        </div>

        <div class="lists">
          <section class="panel list-card">
            <h2 class="list-card__title">Best rated</h2>
            <ul v-if="bestRated.length" class="list">
              <li v-for="item in bestRated" :key="item.id" class="list__row">
                <RouterLink :to="`/resource/${item.id}`" class="list__link">
                  {{ item.title }}
                </RouterLink>
                <span class="list__meta">
                  <StarRating :model-value="item.score.average" readonly size="small" :label="item.title" />
                  <span class="mono list__count">{{ item.score.average }} ({{ item.score.count }})</span>
                </span>
              </li>
            </ul>
            <p v-else class="list__empty">Nothing rated yet.</p>
          </section>

          <section class="panel list-card">
            <h2 class="list-card__title">Needs attention</h2>
            <ul v-if="needsAttention.length" class="list">
              <li v-for="item in needsAttention" :key="item.id" class="list__row">
                <RouterLink :to="`/resource/${item.id}`" class="list__link">
                  {{ item.title }}
                </RouterLink>
                <span class="list__meta">
                  <StarRating :model-value="item.score.average" readonly size="small" :label="item.title" />
                  <span class="mono list__count">{{ item.score.average }} ({{ item.score.count }})</span>
                </span>
              </li>
            </ul>
            <p v-else class="list__empty">Nothing is rating below four.</p>
          </section>
        </div>
      </div>

      <!-- ----------------------------------------------------- resources -- -->
      <div
        v-show="tab === 'resources'"
        id="panel-resources"
        role="tabpanel"
        aria-labelledby="tab-resources"
      >
        <DataTable
          :columns="resourceTableColumns"
          :rows="resourceRows"
          caption="All resources"
          :empty-message="
            libraryState.status === 'ready'
              ? 'No resources match those filters.'
              : 'Loading resources...'
          "
        >
          <template #actions="{ rows }">
            <ExportButtons
              :rows="rows"
              :columns="resourceColumns"
              name="climate-classroom-resources"
              title="Climate Classroom resources"
              subtitle="Exported from the admin dashboard"
            />
          </template>

          <template #cell-title="{ row }">
            <RouterLink :to="`/resource/${row.id}`" class="row-link">{{ row.title }}</RouterLink>
          </template>

          <template #cell-actions="{ row }">
            <span class="row-actions">
              <template v-if="confirming === row.id">
                <button
                  class="inline-btn inline-btn--go"
                  type="button"
                  :aria-label="`Confirm delete of ${row.title}`"
                  @click="remove(row)"
                >
                  Confirm
                </button>
                <button class="inline-btn inline-btn--plain" type="button" @click="confirming = null">
                  Cancel
                </button>
              </template>
              <template v-else>
                <button
                  class="inline-btn inline-btn--plain"
                  type="button"
                  :aria-label="`Email ${row.title} as a PDF`"
                  @click="openMail(row)"
                >
                  Email PDF
                </button>
                <button
                  class="inline-btn"
                  type="button"
                  :aria-label="`Delete ${row.title}`"
                  @click="confirming = row.id"
                >
                  Delete
                </button>
              </template>
            </span>
          </template>

          <template #cell-topic="{ value }">
            <span class="chip" :style="{ '--chip': topicColour(value) }">{{ value }}</span>
          </template>

          <template #cell-rating="{ row }">
            <span v-if="row.ratingCount" class="score">
              <StarRating :model-value="row.rating" readonly size="small" :label="row.title" />
              <span class="score__text mono">{{ row.rating }} ({{ row.ratingCount }})</span>
            </span>
            <span v-else class="mono score__text">Not rated</span>
          </template>
        </DataTable>
      </div>

      <!-- ------------------------------------------------------- ratings -- -->
      <div
        v-show="tab === 'ratings'"
        id="panel-ratings"
        role="tabpanel"
        aria-labelledby="tab-ratings"
      >
        <DataTable
          :columns="ratingColumns"
          :rows="ratingRows"
          caption="All ratings"
          empty-message="No ratings match those filters."
        >
          <template #actions="{ rows }">
            <ExportButtons
              :rows="rows"
              :columns="ratingColumns"
              name="climate-classroom-ratings"
              title="Climate Classroom ratings"
              subtitle="Exported from the admin dashboard"
            />
          </template>

          <template #cell-score="{ value }">
            <StarRating :model-value="value" readonly size="small" :label="`${value} out of 5`" />
          </template>

          <template #cell-resource="{ row }">
            <RouterLink :to="`/resource/${row.resourceId}`" class="row-link">
              {{ row.resource }}
            </RouterLink>
          </template>

          <template #cell-comment="{ row, value }">
            <span v-if="value" class="comment">{{ value }}</span>
            <span v-else class="mono score__text">No comment</span>
            <button
              v-if="confirmingRating === row.id"
              class="inline-btn inline-btn--go"
              type="button"
              @click="removeOneRating(row)"
            >
              Confirm remove
            </button>
            <button
              v-else
              class="inline-btn"
              type="button"
              :aria-label="`Remove the rating by ${row.userName}`"
              @click="confirmingRating = row.id"
            >
              Remove
            </button>
          </template>
        </DataTable>
      </div>

      <!-- ------------------------------------------------------ accounts -- -->
      <div
        v-show="tab === 'accounts'"
        id="panel-accounts"
        role="tabpanel"
        aria-labelledby="tab-accounts"
      >
        <DataTable
          :columns="accountTableColumns"
          :rows="accountRows"
          caption="All accounts"
          empty-message="No accounts match those filters."
        >
          <template #actions="{ rows }">
            <ExportButtons
              :rows="rows"
              :columns="accountColumns"
              name="climate-classroom-accounts"
              title="Climate Classroom accounts"
              subtitle="Exported from the admin dashboard"
            />
          </template>

          <template #cell-name="{ row }">
            <span class="person">
              <span
                class="avatar avatar--small"
                :class="`avatar--${avatarTone(row.id)}`"
                aria-hidden="true"
              >{{ initials(row.name) }}</span>
              {{ row.name }}
              <span v-if="row.id === currentUser.id" class="badge person__self">you</span>
            </span>
          </template>

          <template #cell-role="{ row }">
            <label class="visually-hidden" :for="`role-${row.id}`">Role for {{ row.name }}</label>
            <select
              :id="`role-${row.id}`"
              class="role-select"
              :value="row.roleId"
              :disabled="row.id === currentUser.id"
              @change="changeRole(row, $event)"
            >
              <option v-for="option in roles" :key="option.id" :value="option.id">
                {{ option.label }}
              </option>
            </select>
          </template>

          <template #cell-actions="{ row }">
            <span v-if="row.id !== currentUser.id" class="row-actions">
              <template v-if="confirmingUser === row.id">
                <button
                  class="inline-btn inline-btn--go"
                  type="button"
                  :disabled="deletingUser === row.id"
                  :aria-label="`Confirm delete of the account for ${row.name}`"
                  @click="removeAccount(row)"
                >
                  {{ deletingUser === row.id ? 'Deleting...' : 'Confirm' }}
                </button>
                <button class="inline-btn inline-btn--plain" type="button" @click="confirmingUser = null">
                  Cancel
                </button>
              </template>
              <button
                v-else
                class="inline-btn"
                type="button"
                :aria-label="`Delete the account for ${row.name}`"
                @click="confirmingUser = row.id"
              >
                Delete
              </button>
            </span>
          </template>
        </DataTable>
      </div>

      <!-- -------------------------------------------------------- emails -- -->
      <div
        v-show="tab === 'emails'"
        id="panel-emails"
        role="tabpanel"
        aria-labelledby="tab-emails"
      >
        <DataTable
          :columns="emailColumns"
          :rows="emailRows"
          caption="Emails sent by the app"
          empty-message="No emails yet. Topic alerts go out when a resource is added on a topic someone follows, and PDFs when someone asks for one."
        >
          <template #actions="{ rows }">
            <ExportButtons
              :rows="rows"
              :columns="emailColumns"
              name="climate-classroom-emails"
              title="Climate Classroom emails"
              subtitle="Exported from the admin dashboard"
            />
          </template>
        </DataTable>
      </div>

      <!-- --------------------------------------------------------- trips -- -->
      <div
        v-show="tab === 'trips'"
        id="panel-trips"
        role="tabpanel"
        aria-labelledby="tab-trips"
      >
        <DataTable
          :columns="tripColumns"
          :rows="tripRows"
          caption="Planned excursions"
          empty-message="No trips have been saved yet."
        >
          <template #actions="{ rows }">
            <ExportButtons
              :rows="rows"
              :columns="tripColumns"
              name="climate-classroom-trips"
              title="Climate Classroom planned excursions"
              subtitle="Exported from the admin dashboard"
            />
          </template>
        </DataTable>
      </div>
    </div>

    <dialog ref="mailDialog" class="mail" aria-labelledby="mail-title" @close="onMailClosed">
      <form v-if="mail.row" method="dialog" novalidate @submit.prevent="sendMail">
        <h2 id="mail-title" class="mail__title">Email as a PDF</h2>
        <p class="mail__what">
          <strong>{{ mail.row.title }}</strong> will be sent as a one page PDF attachment, with a link to view it online.
        </p>

        <div class="mail__field">
          <label for="mail-pick">Send to</label>
          <select id="mail-pick" v-model="mail.pick" :aria-invalid="mailTried && !mail.pick" :aria-describedby="mailTried && mailProblem ? 'mail-problem' : undefined">
            <option value="" disabled>Choose a person</option>
            <option v-for="o in mailOptions" :key="o.id" :value="o.id">{{ o.label }}</option>
            <option value="other">Someone else (type an email)</option>
          </select>
        </div>

        <div v-if="mail.pick === 'other'" class="mail__row">
          <div class="mail__field">
            <label for="mail-email">Email address</label>
            <input id="mail-email" v-model="mail.email" type="email" autocomplete="off" :aria-invalid="mailTried && Boolean(mailProblem)" :aria-describedby="mailTried && mailProblem ? 'mail-problem' : undefined" />
          </div>
          <div class="mail__field">
            <label for="mail-name">Their name <span class="mail__opt">(optional)</span></label>
            <input id="mail-name" v-model="mail.name" type="text" maxlength="80" autocomplete="off" />
          </div>
        </div>

        <div class="mail__field">
          <label for="mail-note">
            Note <span class="mail__opt">(optional)</span>
            <span class="mail__count mono">{{ mail.note.length }} / {{ NOTE_MAX }}</span>
          </label>
          <textarea id="mail-note" v-model="mail.note" rows="3" :maxlength="NOTE_MAX"></textarea>
        </div>

        <p v-if="mailTried && mailProblem" id="mail-problem" class="mail__error" role="alert">{{ mailProblem }}</p>
        <p v-if="mail.error" class="mail__error" role="alert">{{ mail.error }}</p>

        <div class="mail__actions">
          <button class="btn" type="submit" :disabled="mail.busy">{{ mail.busy ? 'Sending...' : 'Send PDF' }}</button>
          <button class="btn btn--quiet" type="button" @click="closeMail">Cancel</button>
        </div>
      </form>
    </dialog>
  </div>
</template>

<style scoped>
.page { padding-bottom: 3rem; }

.hero {
  background: linear-gradient(
    180deg,
    color-mix(in srgb, var(--ember) 6%, var(--card)) 0%,
    var(--card) 100%
  );
  border-bottom: 1px solid var(--line);
  padding: 2.25rem 0 1.75rem;
  margin-bottom: 2rem;
}

.hero__inner {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  justify-content: space-between;
}

.hero__title { margin: 0.75rem 0 0; }

.hero__you {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  align-self: flex-start;
}

.hero__whoami {
  display: flex;
  flex-direction: column;
  line-height: 1.3;
}

.hero__email {
  font-size: 0.66rem;
  color: var(--ink-faint);
  text-transform: none;
  letter-spacing: 0;
}

.notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  border-left: 3px solid var(--moss);
  background: var(--card);
  border-radius: var(--radius);
  padding: 0.7rem 0.9rem;
  margin: 0 0 1.5rem;
  box-shadow: var(--shadow-sm);
}

.notice--bad {
  border-left-color: var(--ember);
  background: var(--warn-bg);
}

.notice__close {
  border: 0;
  background: none;
  font-size: 1.2rem;
  line-height: 1;
  color: var(--ink-faint);
  cursor: pointer;
  padding: 0 0.2rem;
}

.slide-enter-active,
.slide-leave-active { transition: opacity 0.2s ease, transform 0.2s ease; }
.slide-enter-from,
.slide-leave-to { opacity: 0; transform: translateY(-4px); }

.tabs {
  display: flex;
  gap: 0.25rem;
  margin: 2rem 0 1.25rem;
  border-bottom: 1px solid var(--line);
  overflow-x: auto;
}

.tab {
  border: 0;
  border-bottom: 2px solid transparent;
  background: none;
  padding: 0.5rem 0.85rem;
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.92rem;
  color: var(--ink-faint);
  cursor: pointer;
  white-space: nowrap;
}

.tab:hover { color: var(--ink); }

.tab--on {
  color: var(--ink);
  font-weight: 700;
  border-bottom-color: var(--ember);
}

/* ------------------------------------------------------------- insights -- */

.insights {
  padding: 1.1rem 1.2rem;
  margin-bottom: 1.25rem;
}

.insights__title {
  font-size: 0.64rem;
  color: var(--ink-faint);
  margin: 0 0 0.75rem;
}

.insights__list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.insight {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
  padding: 0.4rem 0;
  font-size: 0.93rem;
  color: var(--ink-soft);
}

.insight__mark {
  flex: 0 0 auto;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  margin-top: 0.5rem;
}

.insight__mark--info { background: var(--sky); }
.insight__mark--warn { background: var(--ember); }

/* --------------------------------------------------------------- charts -- */

.charts {
  display: grid;
  gap: 1rem;
  grid-template-columns: 1fr;
  /* Charts differ in height; stretching them to match leaves dead space. */
  align-items: start;
  margin-bottom: 1.25rem;
}

.lists {
  display: grid;
  gap: 1rem;
  grid-template-columns: 1fr;
}

.list-card { padding: 1.1rem 1.2rem; }

.list-card__title {
  font-size: 0.98rem;
  margin: 0 0 0.75rem;
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.list__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 0.5rem 0;
  border-top: 1px solid var(--line);
}

.list__link {
  color: var(--ink);
  text-decoration: none;
  font-size: 0.92rem;
}

.list__link:hover { color: var(--sky); }

.list__meta {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.list__count { font-size: 0.62rem; color: var(--ink-faint); }

.list__empty {
  margin: 0;
  color: var(--ink-faint);
  font-style: italic;
  font-size: 0.9rem;
}

/* ---------------------------------------------------------- table cells -- */

.chip {
  display: inline-block;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.62rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 0.18rem 0.5rem;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--chip) 40%, transparent);
  color: color-mix(in srgb, var(--chip) 70%, #000); /* WCAG 1.4.3 */
  background: color-mix(in srgb, var(--chip) 8%, white);
  white-space: nowrap;
}

.row-link {
  color: var(--ink);
  text-decoration: none;
  font-weight: 700;
}

.row-link:hover { color: var(--sky); }

.inline-btn {
  display: inline-block;
  margin-top: 0.35rem;
  padding: 0.2rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--ember) 45%, transparent);
  border-radius: var(--radius);
  background: var(--card);
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--ember);
  cursor: pointer;
}

.inline-btn:hover { background: var(--warn-bg); }

.mail {
  width: min(34rem, calc(100vw - 2rem));
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 1.5rem;
  background: var(--card);
  color: var(--ink);
}

.mail::backdrop {
  background: rgba(20, 35, 43, 0.45);
}

.mail__title {
  margin: 0 0 0.5rem;
  font-size: 1.2rem;
}

.mail__what {
  margin: 0 0 1.1rem;
  color: var(--ink-soft);
}

.mail__field {
  margin-bottom: 0.9rem;
}

.mail__field label {
  display: block;
  font-weight: 600;
  margin-bottom: 0.3rem;
}

.mail__field select,
.mail__field input,
.mail__field textarea {
  width: 100%;
}

.mail__row {
  display: grid;
  gap: 0 0.8rem;
}

@media (min-width: 576px) {
  .mail__row { grid-template-columns: 3fr 2fr; }
}

.mail__opt {
  font-weight: 400;
  color: var(--ink-soft);
}

.mail__count {
  float: right;
  font-size: 0.7rem;
  font-weight: 400;
  color: var(--ink-soft);
}

.mail__error {
  color: var(--ember);
  font-weight: 600;
  margin: 0 0 0.8rem;
}

.mail__actions {
  display: flex;
  gap: 0.6rem;
  border-top: 1px solid var(--line);
  padding-top: 1rem;
}
.row-actions { display: inline-flex; gap: 0.35rem; flex-wrap: wrap; }
.row-actions .inline-btn { margin-top: 0; }
.inline-btn--plain { color: var(--ink-soft); border-color: var(--line-strong); }
.inline-btn--plain:hover { background: var(--paper); }
.inline-btn--go { background: var(--ember); color: #fff; border-color: var(--ember); }
.inline-btn--go:hover { background: #8f3622; }

.score { display: inline-flex; align-items: center; gap: 0.35rem; }
.score__text { font-size: 0.65rem; color: var(--ink-faint); }

.comment {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  color: var(--ink-soft);
  font-size: 0.86rem;
}

.person { display: inline-flex; align-items: center; gap: 0.45rem; }

.person__self {
  font-size: 0.55rem;
  padding: 0.1rem 0.4rem;
}

.role-select {
  width: auto;
  min-width: 9.5rem;
  padding: 0.3rem 0.5rem;
  font-size: 0.85rem;
}

/* ----------------------------------------------------------- responsive -- */

@media (min-width: 768px) {
  .hero__inner { flex-direction: row; align-items: flex-start; }
  .lists { grid-template-columns: repeat(2, 1fr); }
}

@media (min-width: 992px) {
  .charts { grid-template-columns: repeat(2, 1fr); }
}

@media (min-width: 1400px) {
  .charts { grid-template-columns: repeat(3, 1fr); }
}
</style>
