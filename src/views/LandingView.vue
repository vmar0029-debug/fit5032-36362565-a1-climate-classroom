<script setup>
import { computed, onMounted } from 'vue'
import { useLibrary } from '@/composables/useLibrary'
import { useLocations } from '@/composables/useLocations'

/**
 * Home page for visitors who are not signed in: what Climate Classroom is,
 * how it helps, who it is for, and how to start. Numbers and titles are
 * live, read from the guest-safe collections (publicTitles, locations).
 */
const { state, resources, topics } = useLibrary()
const { venues, loadVenues } = useLocations()

onMounted(loadVenues)

const ready = computed(() => state.status === 'ready')
const newest = computed(() => resources.value.slice(0, 5))
const topicList = computed(() => topics.value.filter((t) => t !== 'All topics'))

/** "8 activities across 5 topics, and 10 places to visit around Melbourne." */
const summary = computed(() => {
  const n = resources.value.length
  const t = topicList.value.length
  const v = venues.value.length
  const parts = [`${n} ${n === 1 ? 'activity' : 'activities'} across ${t} ${t === 1 ? 'topic' : 'topics'}`]
  if (v) parts.push(`${v} ${v === 1 ? 'place' : 'places'} to visit around Melbourne`)
  return parts.join(', and ') + '.'
})

/*
 * Decorative warming stripes: cool blues giving way to warm reds, the way
 * climate scientists show a warming trend. A smooth rise with a small
 * deterministic wobble, so it draws the same every time. Not real data,
 * so it is hidden from assistive technology.
 */
const STRIPE_COLOURS = ['#08306b', '#2171b5', '#6baed6', '#c6dbef', '#fcbba1', '#fb6a4a', '#cb181d', '#67000d']

/** Blends between neighbouring colours, so each stripe gets its own shade. */
function shade(v) {
  const scaled = v * (STRIPE_COLOURS.length - 1)
  const i = Math.min(STRIPE_COLOURS.length - 2, Math.floor(scaled))
  const t = scaled - i
  const rgb = (hex) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16))
  const a = rgb(STRIPE_COLOURS[i])
  const b = rgb(STRIPE_COLOURS[i + 1])
  return `rgb(${a.map((c, k) => Math.round(c + (b[k] - c) * t)).join(',')})`
}

const stripes = Array.from({ length: 96 }, (_, i) => {
  const trend = Math.pow(i / 95, 1.9)
  const wobble = Math.sin(i * 2.3) * 0.07 + Math.sin(i * 0.71) * 0.05 + Math.sin(i * 5.9) * 0.03
  return shade(Math.min(1, Math.max(0, trend * 0.9 + 0.05 + wobble)))
})
</script>

<template>
  <div class="landing">
    <section class="hero shell" aria-labelledby="hero-title">
      <h1 id="hero-title">Climate lessons worth teaching, shared by the people who teach them.</h1>
      <p class="hero__lede">
        Climate Classroom is a free library of hands on climate activities for schools and
        community groups in Melbourne. Find something to run this week, see how it went for
        others, and plan a visit to a place where students can see it for real.
      </p>
      <div class="hero__actions">
        <RouterLink :to="{ name: 'register' }" class="btn btn--big">Create a free account</RouterLink>
        <RouterLink :to="{ name: 'login' }" class="btn btn--quiet btn--big">Sign in</RouterLink>
      </div>
    </section>

    <div class="stripes" aria-hidden="true">
      <span v-for="(colour, i) in stripes" :key="i" :style="{ background: colour }"></span>
    </div>

    <section class="shell block" aria-labelledby="help-title">
      <h2 id="help-title">What you can do here</h2>
      <div class="features">
        <article class="feature">
          <svg class="feature__icon" viewBox="0 0 32 32" aria-hidden="true">
            <rect x="5" y="4" width="16" height="22" rx="2" />
            <path d="M9 10h8M9 15h8M9 20h5" />
            <circle cx="22" cy="21" r="5" />
            <path d="M26 25l3 3" />
          </svg>
          <h3>Find an activity</h3>
          <p>
            Search by topic, year level and time needed. Every activity says what students do and
            how long it takes, and comes with ratings from people who ran it.
          </p>
        </article>
        <article class="feature">
          <svg class="feature__icon" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M16 28s-9-8.2-9-15a9 9 0 0 1 18 0c0 6.8-9 15-9 15z" />
            <circle cx="16" cy="13" r="3.2" />
          </svg>
          <h3>Plan an excursion</h3>
          <p>
            Find gardens, farms, museums and environment parks near your school, then get walking,
            cycling or driving directions, and save the trip for later.
          </p>
        </article>
        <article class="feature">
          <svg class="feature__icon" viewBox="0 0 32 32" aria-hidden="true">
            <rect x="4" y="8" width="24" height="17" rx="2" />
            <path d="M4 10l12 8 12-8" />
          </svg>
          <h3>Hear about new activities</h3>
          <p>
            Pick the topics you care about, like water or energy, and get an email when someone
            adds something new on them. Save anything you want to come back to.
          </p>
        </article>
      </div>
    </section>

    <section class="shell block library-peek" aria-labelledby="peek-title">
      <div class="peek__head">
        <h2 id="peek-title">Newest in the library</h2>
        <p v-if="ready && resources.length" class="peek__summary">{{ summary }}</p>
      </div>

      <p v-if="state.status === 'loading'" class="muted">Loading the latest titles...</p>
      <p v-else-if="state.status === 'error'" class="muted">
        The latest titles could not be loaded just now. You can still
        <RouterLink :to="{ name: 'register' }">create a free account</RouterLink>.
      </p>

      <template v-else-if="ready">
        <ol class="peek" aria-label="Newest activities">
          <li v-for="item in newest" :key="item.id" class="peek__row">
            <span class="peek__topic">{{ item.topic }}</span>
            <RouterLink :to="`/resource/${item.id}`" class="peek__title">{{ item.title }}</RouterLink>
            <span class="peek__lock">Sign in to open</span>
          </li>
        </ol>
      </template>
    </section>

    <section class="shell block" aria-labelledby="who-title">
      <h2 id="who-title">Who it is for</h2>
      <div class="who">
        <div class="who__col">
          <h3>Community learners</h3>
          <p>Parents, students, volunteers and anyone curious about climate.</p>
          <ul>
            <li>Open every activity in full</li>
            <li>Rate what you have tried</li>
            <li>Save activities for later</li>
            <li>Get emails on the topics you follow</li>
            <li>Plan visits to places nearby</li>
          </ul>
          <RouterLink :to="{ name: 'register', query: { role: 'learner' } }" class="btn btn--quiet">
            Join as a learner
          </RouterLink>
        </div>
        <div class="who__col">
          <h3>Educators</h3>
          <p>Teachers and group leaders who run activities with a class.</p>
          <ul>
            <li>Everything a learner gets</li>
            <li>Share your own activities with the library</li>
            <li>Plan class excursions and keep them on your dashboard</li>
          </ul>
          <RouterLink :to="{ name: 'register', query: { role: 'educator' } }" class="btn btn--quiet">
            Join as an educator
          </RouterLink>
        </div>
      </div>
    </section>

    <section class="shell block" aria-labelledby="start-title">
      <h2 id="start-title">Getting started</h2>
      <ol class="steps">
        <li>
          <h3>Create a free account</h3>
          <p>An email address and a password, or your Google account. It takes under a minute.</p>
        </li>
        <li>
          <h3>Choose your topics</h3>
          <p>Tick the topics you want to hear about on your dashboard. You can change them any time.</p>
        </li>
        <li>
          <h3>Find, run and rate</h3>
          <p>Open an activity, run it, then tell others how it went so the best ones rise to the top.</p>
        </li>
      </ol>
    </section>

    <section class="cta" aria-labelledby="cta-title">
      <div class="shell cta__inner">
        <div>
          <h2 id="cta-title">Ready to teach something this week?</h2>
          <p>Free for everyone. Run by a not for profit.</p>
        </div>
        <div class="cta__actions">
          <RouterLink :to="{ name: 'register' }" class="btn btn--light btn--big">Create a free account</RouterLink>
          <RouterLink :to="{ name: 'login' }" class="cta__signin">I already have an account</RouterLink>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.landing {
  padding-bottom: 0;
}

/* --------------------------------------------------------------- hero -- */

.hero {
  padding-top: 3rem;
  padding-bottom: 2.5rem;
}

.hero h1 {
  font-size: clamp(2.2rem, 6.4vw, 4.4rem);
  line-height: 1.02;
  letter-spacing: -0.035em;
  max-width: 15ch;
  margin: 0 0 1.25rem;
}

.hero__lede {
  font-size: 1.12rem;
  line-height: 1.7;
  color: var(--ink-soft);
  max-width: 58ch;
  margin: 0 0 1.75rem;
}

.hero__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1rem;
}

.btn--big {
  padding: 0.8rem 1.4rem;
  font-size: 1rem;
  text-decoration: none;
}

/* The one bold element: a full width band of warming stripes. */
.stripes {
  display: flex;
  height: clamp(56px, 9vw, 104px);
}

.stripes span {
  flex: 1 1 0;
}

/* ------------------------------------------------------------- blocks -- */

.block {
  padding-top: 3.25rem;
  padding-bottom: 0.5rem;
}

.block h2 {
  font-size: clamp(1.5rem, 3vw, 2rem);
  margin-bottom: 1.5rem;
}

.block h3 {
  font-size: 1.08rem;
  margin: 0 0 0.45rem;
}

.muted {
  color: var(--ink-faint);
}

/* Features: ruled columns rather than boxed cards. */
.features {
  display: grid;
  grid-template-columns: 1fr;
  gap: 1.75rem;
}

.feature {
  border-top: 2px solid var(--ink);
  padding-top: 1.1rem;
}

.feature p {
  color: var(--ink-soft);
  margin: 0;
}

.feature__icon {
  width: 32px;
  height: 32px;
  margin-bottom: 0.7rem;
  fill: none;
  stroke: var(--moss);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* Newest titles: a plain list, like the spine of a catalogue. */
.peek__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.25rem 2rem;
  margin-bottom: 1rem;
}

.peek__head h2 {
  margin-bottom: 0;
}

.peek__summary {
  margin: 0;
  color: var(--ink-soft);
}

.peek {
  list-style: none;
  margin: 0;
  padding: 0;
  border-top: 1px solid var(--line-strong);
}

.peek__row {
  display: grid;
  grid-template-columns: 1fr;
  gap: 0.15rem 1.25rem;
  align-items: baseline;
  padding: 0.85rem 0;
  border-bottom: 1px solid var(--line);
}

.peek__topic {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 0.82rem;
  color: var(--moss);
}

.peek__title {
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-size: 1.12rem;
  font-weight: 700;
  color: var(--ink);
  text-decoration: none;
}

.peek__title:hover {
  color: var(--sky);
  text-decoration: underline;
}

.peek__lock {
  font-size: 0.85rem;
  color: var(--ink-faint);
}

/* Who it is for */
.who {
  display: grid;
  grid-template-columns: 1fr;
  gap: 2rem;
}

.who__col p {
  color: var(--ink-soft);
}

.who__col ul {
  margin: 0 0 1.25rem;
  padding-left: 1.1rem;
}

.who__col li {
  margin-bottom: 0.3rem;
}

.who__col .btn {
  text-decoration: none;
}

/* Getting started: a real sequence, so it is numbered. */
.steps {
  list-style: none;
  counter-reset: step;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: 1fr;
  gap: 1.5rem;
}

.steps li {
  counter-increment: step;
  position: relative;
  padding-left: 3.25rem;
}

.steps li::before {
  content: counter(step);
  position: absolute;
  left: 0;
  top: -0.2rem;
  width: 2.3rem;
  height: 2.3rem;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-weight: 700;
  color: var(--paper);
  background: var(--sky);
}

.steps p {
  color: var(--ink-soft);
  margin: 0;
}

/* Closing call to action */
.cta {
  margin-top: 3.5rem;
  background: var(--ink);
  color: var(--paper);
}

.cta__inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1.25rem 2rem;
  padding-top: 2.5rem;
  padding-bottom: 2.5rem;
}

.cta h2 {
  color: var(--paper);
  font-size: clamp(1.4rem, 3vw, 1.9rem);
  margin: 0 0 0.35rem;
}

.cta p {
  margin: 0;
  color: #c9d4d0;
}

.cta__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1.25rem;
}

.btn--light {
  background: var(--paper);
  color: var(--ink);
  border-color: var(--paper);
}

.btn--light:hover {
  background: #ffffff;
  color: var(--ink);
  border-color: #ffffff;
}

.cta__signin {
  color: var(--paper);
  font-family: "Helvetica Neue", Arial, sans-serif;
  font-weight: 700;
}

.cta :focus-visible {
  outline-color: var(--paper);
}

/* -------------------------------------------------------- breakpoints -- */

@media (min-width: 768px) {
  .hero {
    padding-top: 4.5rem;
    padding-bottom: 3.25rem;
  }

  .features {
    grid-template-columns: repeat(3, 1fr);
    gap: 2.25rem;
  }

  .peek__row {
    grid-template-columns: 9.5rem 1fr auto;
  }

  .who {
    grid-template-columns: 1fr 1fr;
    gap: 3rem;
  }

  .steps {
    grid-template-columns: repeat(3, 1fr);
    gap: 2.25rem;
  }

  .block {
    padding-top: 4.25rem;
  }
}
</style>
