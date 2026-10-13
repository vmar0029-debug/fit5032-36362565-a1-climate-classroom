<script setup>
import { computed, ref } from 'vue'

/**
 * Documentation and a live "Try it" console for the public REST API
 * (functions/lib/api.js, served at /api by Firebase Hosting). It is public,
 * like the API, because schools and other sites are who it is for.
 */
const origin = typeof window !== 'undefined' ? window.location.origin : ''
const base = `${origin}/api`

const ENDPOINTS = [
  {
    id: 'resources',
    path: '/api/resources',
    summary: 'Resource titles, with topic and rating summary. Full lesson content stays behind sign in.',
    params: [
      ['topic', 'Only this topic, for example Water'],
      ['q', 'Words to look for in the title'],
      ['sort', 'newest (default), rating or title'],
      ['limit', '1 to 100, default 20'],
      ['offset', 'How many to skip, for paging']
    ],
    example: '?topic=Water&sort=rating&limit=5'
  },
  {
    id: 'resource',
    path: '/api/resources/{id}',
    summary: 'One resource by its id.',
    params: [],
    example: ''
  },
  {
    id: 'topics',
    path: '/api/topics',
    summary: 'Each topic with how many resources it has and their average rating.',
    params: [],
    example: ''
  },
  {
    id: 'venues',
    path: '/api/venues',
    summary: 'Excursion venues around Melbourne. Add near to sort by distance.',
    params: [
      ['type', 'For example Museum or Garden'],
      ['topic', 'Venues that suit this topic'],
      ['near', 'lat,lng, for example -37.81,144.96'],
      ['radius', 'Kilometres from near'],
      ['limit', '1 to 100']
    ],
    example: '?near=-37.81,144.96&radius=10'
  }
]

const PRESETS = [
  { label: 'GET /api', path: '/api' },
  { label: 'GET /api/resources', path: '/api/resources?limit=5' },
  { label: 'Water, best rated first', path: '/api/resources?topic=Water&sort=rating' },
  { label: 'GET /api/topics', path: '/api/topics' },
  { label: 'Venues within 10 km of the CBD', path: '/api/venues?near=-37.81,144.96&radius=10' }
]

const request = ref(PRESETS[1].path)
const result = ref(null)
const busy = ref(false)

const requestError = computed(() =>
  request.value.trim().startsWith('/api') ? '' : 'Requests start with /api'
)

async function run() {
  if (requestError.value) return
  busy.value = true
  const started = performance.now()
  try {
    const res = await fetch(request.value.trim(), { headers: { Accept: 'application/json' } })
    const text = await res.text()
    let pretty = text
    try { pretty = JSON.stringify(JSON.parse(text), null, 2) } catch { /* not JSON */ }
    result.value = { status: res.status, ok: res.ok, ms: Math.round(performance.now() - started), body: pretty }
  } catch (error) {
    result.value = { status: 0, ok: false, ms: 0, body: `Could not reach the API: ${error.message}` }
  } finally {
    busy.value = false
  }
}

function pick(path) {
  request.value = path
  run()
}

const curl = computed(() => `curl "${base}/resources?topic=Water&limit=5"`)
const js = computed(() => `const res = await fetch('${base}/venues?near=-37.81,144.96&radius=10')
const { data } = await res.json()
data.forEach((v) => console.log(v.name, v.distanceKm + ' km'))`)
</script>

<template>
  <div class="page shell">
    <header class="intro">
      <p class="eyebrow mono">Open data</p>
      <h1>Climate Classroom API</h1>
      <p class="lede">
        A free, read only JSON API for schools, councils and other sites. It shares what anyone can
        see on Climate Classroom without an account: resource titles with their ratings, topics,
        and excursion venues. No key is needed.
      </p>
      <dl class="facts">
        <div><dt class="mono">Base URL</dt><dd><code>{{ base }}</code></dd></div>
        <div><dt class="mono">Format</dt><dd>JSON, UTF-8</dd></div>
        <div><dt class="mono">Methods</dt><dd>GET only</dd></div>
        <div><dt class="mono">CORS</dt><dd>Open to any site</dd></div>
      </dl>
    </header>

    <section class="block" aria-labelledby="try-title">
      <h2 id="try-title">Try it</h2>
      <div class="presets" role="group" aria-label="Example requests">
        <button v-for="p in PRESETS" :key="p.path" class="chip-btn" type="button" @click="pick(p.path)">
          {{ p.label }}
        </button>
      </div>
      <form class="console" novalidate @submit.prevent="run">
        <label for="api-request" class="visually-hidden">Request path</label>
        <span class="console__verb mono" aria-hidden="true">GET</span>
        <input
          id="api-request"
          v-model="request"
          class="console__input mono"
          type="text"
          spellcheck="false"
          autocomplete="off"
          :aria-invalid="Boolean(requestError)"
          :aria-describedby="requestError ? 'api-request-error' : undefined"
        />
        <button class="btn" type="submit" :disabled="busy">{{ busy ? 'Sending...' : 'Send' }}</button>
      </form>
      <p v-if="requestError" id="api-request-error" class="error mono">{{ requestError }}</p>

      <div aria-live="polite">
        <div v-if="result" class="response">
          <p class="response__meta mono">
            <span class="status" :class="result.ok ? 'status--ok' : 'status--bad'">{{ result.status || 'Network error' }}</span>
            <span v-if="result.ms">{{ result.ms }} ms</span>
          </p>
          <pre class="response__body" tabindex="0" aria-label="Response body">{{ result.body }}</pre>
        </div>
      </div>
    </section>

    <section class="block" aria-labelledby="endpoints-title">
      <h2 id="endpoints-title">Endpoints</h2>
      <article v-for="e in ENDPOINTS" :key="e.id" class="endpoint">
        <h3 class="endpoint__path mono"><span class="endpoint__verb">GET</span> {{ e.path }}</h3>
        <p>{{ e.summary }}</p>
        <table v-if="e.params.length" class="params">
          <caption class="visually-hidden">Query parameters for {{ e.path }}</caption>
          <thead><tr><th scope="col">Parameter</th><th scope="col">Meaning</th></tr></thead>
          <tbody>
            <tr v-for="[name, meaning] in e.params" :key="name"><td><code>{{ name }}</code></td><td>{{ meaning }}</td></tr>
          </tbody>
        </table>
        <button v-if="e.example" class="chip-btn" type="button" @click="pick(e.path + e.example)">
          Try {{ e.path }}{{ e.example }}
        </button>
      </article>
    </section>

    <section class="block" aria-labelledby="examples-title">
      <h2 id="examples-title">Examples</h2>
      <h3 class="small-head">curl</h3>
      <pre class="code" tabindex="0" aria-label="curl example">{{ curl }}</pre>
      <h3 class="small-head">JavaScript</h3>
      <pre class="code" tabindex="0" aria-label="JavaScript example">{{ js }}</pre>
    </section>

    <section class="block" aria-labelledby="rules-title">
      <h2 id="rules-title">Good to know</h2>
      <ul class="notes">
        <li>Errors always look like <code>{"error": {"status", "code", "message"}}</code>, with status 400, 404 or 405.</li>
        <li>Answers are cached for up to five minutes, so a new resource can take a few minutes to appear.</li>
        <li>Each resource has a <code>url</code> that opens it on Climate Classroom. Reading the full lesson needs a free account.</li>
        <li>Venue details are a guide. Check with the venue before you book.</li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.intro { padding: 2.5rem 0 0.5rem; max-width: 46rem; }
.eyebrow { color: var(--moss); font-size: 0.72rem; letter-spacing: 0.08em; text-transform: uppercase; margin: 0 0 0.4rem; }
.lede { color: var(--ink-soft); font-size: 1.05rem; }
.facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); gap: 0.8rem; margin: 1.5rem 0 0; }
.facts dt { font-size: 0.68rem; letter-spacing: 0.06em; text-transform: uppercase; color: var(--ink-soft); }
.facts dd { margin: 0.2rem 0 0; overflow-wrap: anywhere; }
.block { margin-top: 2.5rem; }
.block h2 { font-size: 1.25rem; }
.presets { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 0.9rem; }
.chip-btn {
  border: 1px solid var(--line-strong);
  background: var(--card);
  color: var(--ink);
  border-radius: 999px;
  padding: 0.35rem 0.8rem;
  font-size: 0.85rem;
  cursor: pointer;
  overflow-wrap: anywhere;
  text-align: left;
}
.chip-btn:hover { background: var(--paper); }
.console { display: flex; gap: 0.5rem; align-items: stretch; flex-wrap: wrap; }
.console__verb { align-self: center; font-weight: 700; color: var(--moss); }
.console__input { flex: 1 1 14rem; min-width: 0; }
.error { color: var(--ember); font-size: 0.75rem; margin: 0.4rem 0 0; }
.response { margin-top: 1rem; border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); }
.response__meta { display: flex; gap: 0.8rem; align-items: center; margin: 0; padding: 0.6rem 0.9rem; border-bottom: 1px solid var(--line); font-size: 0.8rem; }
.status { font-weight: 700; padding: 0.1rem 0.5rem; border-radius: var(--radius); }
.status--ok { background: color-mix(in srgb, var(--moss) 14%, white); color: #1f4d37; }
.status--bad { background: var(--warn-bg); color: #8f3622; }
.response__body, .code {
  margin: 0;
  padding: 0.9rem;
  max-height: 24rem;
  overflow: auto;
  font-size: 0.8rem;
  line-height: 1.5;
  white-space: pre;
}
.code { border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); max-height: none; }
.endpoint { border-top: 1px solid var(--line); padding: 1.1rem 0; }
.endpoint__path { font-size: 1rem; margin: 0 0 0.4rem; overflow-wrap: anywhere; }
.endpoint__verb { color: var(--moss); margin-right: 0.4rem; }
.params { width: 100%; border-collapse: collapse; margin: 0.6rem 0 0.9rem; font-size: 0.9rem; }
.params th, .params td { text-align: left; padding: 0.4rem 0.6rem; border-bottom: 1px solid var(--line); vertical-align: top; }
.params th { font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--ink-soft); }
.small-head { font-size: 0.95rem; margin: 1.2rem 0 0.5rem; }
.notes li { margin: 0.4rem 0; }
code { overflow-wrap: anywhere; }
</style>
