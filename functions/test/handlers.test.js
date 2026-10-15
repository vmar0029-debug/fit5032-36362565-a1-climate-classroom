/**
 * Runs the real exported Cloud Functions with Firestore, SendGrid and fetch
 * replaced by small fakes, so auth checks, permissions, quotas, the PDF
 * attachment and the email log are tested end to end without a network.
 *
 * Needs: node --test --experimental-test-module-mocks (see npm test).
 */
import { mock, test } from 'node:test'
import assert from 'node:assert/strict'

process.env.SENDGRID_API_KEY = 'SG.test'
process.env.GEMINI_API_KEY = 'AIza.test'
process.env.SENDGRID_FROM_EMAIL = 'sender@example.org'
process.env.APP_URL = 'https://app.example'
process.env.GEMINI_MODEL = 'gemini-test'
process.env.GCLOUD_PROJECT = 'demo-test'

// ------------------------------------------------------------ fake Firestore --
const store = {
  users: {
    learner1: { name: 'Dhruv', email: 'dhruv@x.org', role: 'learner' },
    edu1: { name: 'Tiru', email: 'tiru@x.org', role: 'educator' },
    coord1: { name: 'Prayaksha', email: 'boss@x.org', role: 'coordinator' }
  },
  resources: { r1: { title: 'Build a rain gauge', summary: 'Learners build a rain gauge and record rainfall for two weeks.', topic: 'Water', level: 4, minutes: 40, contributor: 'Tiru' } },
  publicTitles: { r1: { title: 'Build a rain gauge', topic: 'Water', createdAt: { toDate: () => new Date('2026-10-01T00:00:00Z') } } },
  ratings: { a: { resourceId: 'r1', score: 4, comment: 'secret comment', userName: 'Someone' } },
  locations: { v1: { name: 'CERES', type: 'Park', address: 'Brunswick', lat: -37.77, lng: 144.98, topics: ['Water'] } },
  quotas: {},
  emailLog: {}
}
let autoId = 0
const docRef = (col, id) => ({
  id,
  get: async () => ({ id, exists: id in (store[col] || {}), data: () => store[col][id] }),
  set: async (v) => { store[col][id] = v }
})
const collection = (col) => ({
  doc: (id) => docRef(col, id),
  add: async (v) => { const id = `auto${++autoId}`; store[col][id] = v; return { id } },
  get: async () => ({ docs: Object.entries(store[col]).map(([id, v]) => ({ id, data: () => v })) }),
  select: (...fields) => ({
    get: async () => ({ docs: Object.entries(store[col]).map(([id, v]) => ({ id, data: () => Object.fromEntries(fields.map((f) => [f, v[f]])) })) })
  })
})
const fakeDb = {
  collection,
  runTransaction: async (fn) => fn({ get: (ref) => ref.get(), set: (ref, v) => ref.set(v) })
}
const realApp = await import('firebase-admin/app')
mock.module('firebase-admin/app', { namedExports: { ...realApp, initializeApp: () => ({}) } })
mock.module('firebase-admin/firestore', {
  namedExports: { getFirestore: () => fakeDb, FieldValue: { serverTimestamp: () => 'NOW' } }
})

// ------------------------------------------------------------- fake SendGrid --
const sent = []
let failNext = false
mock.module('@sendgrid/mail', {
  defaultExport: {
    setApiKey: () => {},
    send: async (msg) => {
      if (failNext) { failNext = false; const e = new Error('Forbidden'); e.code = 403; throw e }
      sent.push(msg)
      return [{ statusCode: 202 }]
    }
  }
})

const fns = await import('../index.js')
const asUser = (uid, data) => ({ auth: uid ? { uid, token: {} } : undefined, data, rawRequest: {} })
const lastLog = () => Object.values(store.emailLog).at(-1)

// -------------------------------------------------------- emailResourcePdf --

test('PDF email: guests are refused', async () => {
  await assert.rejects(fns.emailResourcePdf.run(asUser(null, { resourceId: 'r1' })), (e) => e.code === 'unauthenticated')
})

test('PDF email: a learner gets it at their own address, whatever they ask for', async () => {
  const out = await fns.emailResourcePdf.run(asUser('learner1', { resourceId: 'r1', to: { email: 'someone@else.com' }, note: 'spam' }))
  assert.equal(out.ok, true)
  assert.equal(out.to, 'you')
  const msg = sent.at(-1)
  assert.equal(msg.to.email, 'dhruv@x.org')
  assert.equal(msg.attachments.length, 1)
  assert.equal(msg.attachments[0].type, 'application/pdf')
  assert.equal(msg.attachments[0].disposition, 'attachment')
  assert.equal(msg.attachments[0].filename, 'build-a-rain-gauge.pdf')
  assert.equal(Buffer.from(msg.attachments[0].content, 'base64').subarray(0, 5).toString(), '%PDF-')
  assert.ok(!msg.text.includes('spam'), 'only coordinators can add a note')
  assert.equal(msg.trackingSettings.clickTracking.enable, false)
  assert.equal(lastLog().type, 'resource-pdf')
  assert.equal(lastLog().status, 'sent')
  assert.equal(lastLog().toDomain, 'x.org')
  assert.ok(!JSON.stringify(lastLog()).includes('dhruv@x.org'), 'log keeps no address')
})

test('PDF email: a coordinator can send to another person with a note and reply-to', async () => {
  const out = await fns.emailResourcePdf.run(asUser('coord1', { resourceId: 'r1', to: { email: 'Teacher@School.edu.au', name: 'Ms Lee' }, note: 'For term 3' }))
  assert.equal(out.to, 'teacher@school.edu.au')
  const msg = sent.at(-1)
  assert.equal(msg.to.email, 'teacher@school.edu.au')
  assert.deepEqual(msg.replyTo, { email: 'boss@x.org', name: 'Prayaksha' })
  assert.ok(msg.text.includes('For term 3'))
  assert.match(msg.subject, /Prayaksha shared a resource/)
})

test('PDF email: missing resource and bad input', async () => {
  await assert.rejects(fns.emailResourcePdf.run(asUser('coord1', { resourceId: 'nope' })), (e) => e.code === 'not-found')
  await assert.rejects(fns.emailResourcePdf.run(asUser('coord1', {})), (e) => e.code === 'invalid-argument')
})

test('PDF email: a SendGrid failure is logged with the reason and reported politely', async () => {
  failNext = true
  await assert.rejects(fns.emailResourcePdf.run(asUser('edu1', { resourceId: 'r1' })), (e) => e.code === 'internal' && !/Forbidden/.test(e.message))
  assert.equal(lastLog().status, 'failed')
  assert.match(lastLog().error, /403: Forbidden/)
})

test('PDF email: learners are limited to 5 a day', async () => {
  store.quotas = {}
  for (let i = 0; i < 5; i++) await fns.emailResourcePdf.run(asUser('learner1', { resourceId: 'r1' }))
  await assert.rejects(fns.emailResourcePdf.run(asUser('learner1', { resourceId: 'r1' })), (e) => e.code === 'resource-exhausted')
})

// ------------------------------------------------------------ suggestLesson --

const goodInput = { title: 'Build a rain gauge', topic: 'Water', level: 4, minutes: 40 }

test('Gemini helper: only educators and coordinators', async () => {
  await assert.rejects(fns.suggestLesson.run(asUser(null, goodInput)), (e) => e.code === 'unauthenticated')
  await assert.rejects(fns.suggestLesson.run(asUser('learner1', goodInput)), (e) => e.code === 'permission-denied')
  await assert.rejects(fns.suggestLesson.run(asUser('edu1', { ...goodInput, title: 'x' })), (e) => e.code === 'invalid-argument')
})

test('Gemini helper: returns the cleaned suggestion', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    assert.ok(url.includes('/models/gemini-test:generateContent'))
    assert.equal(init.headers['x-goog-api-key'], 'AIza.test')
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ summary: 'Learners build a rain gauge and log daily rainfall for two weeks.', questions: ['Why measure rain?', 'Where should it go?', 'What affects it?'] }) }] } }] }) }
  }
  try {
    const out = await fns.suggestLesson.run(asUser('edu1', goodInput))
    assert.match(out.summary, /^Learners build/)
    assert.equal(out.questions.length, 3)
    assert.equal(typeof out.remaining, 'number')
  } finally {
    globalThis.fetch = realFetch
  }
})

test('Gemini helper: an upstream failure is friendly for educators, detailed for coordinators', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = async () => ({ ok: false, status: 403, json: async () => ({ error: { message: 'API key not valid' } }) })
  try {
    await assert.rejects(fns.suggestLesson.run(asUser('edu1', goodInput)), (e) => e.code === 'unavailable' && !/API key/.test(e.message))
    await assert.rejects(fns.suggestLesson.run(asUser('coord1', goodInput)), (e) => e.code === 'unavailable' && /API key not valid/.test(e.message))
  } finally {
    globalThis.fetch = realFetch
  }
})

test('Gemini helper: high demand gives a clear "busy" message', async () => {
  const realFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    if (url.endsWith('/models?pageSize=200')) return { ok: true, status: 200, json: async () => ({ models: [] }) }
    return { ok: false, status: 503, json: async () => ({ error: { message: 'This model is currently experiencing high demand.' } }) }
  }
  try {
    await assert.rejects(fns.suggestLesson.run(asUser('edu1', goodInput)), (e) => e.code === 'unavailable' && /very busy/.test(e.message) && !/high demand/.test(e.message))
  } finally {
    globalThis.fetch = realFetch
  }
})

// ---------------------------------------------------------------------- api --

function fakeRes() {
  const res = { statusCode: 200, headers: {}, body: undefined }
  res.set = (h, v) => { if (typeof h === 'string') res.headers[h] = v; else Object.assign(res.headers, h); return res }
  res.setHeader = (h, v) => { res.headers[h] = v; return res }
  res.getHeader = (h) => res.headers[h]
  res.on = () => res
  res.once = () => res
  res.locals = {}
  res.status = (s) => { res.statusCode = s; return res }
  res.send = (b) => { res.body = b; res.done?.(); return res }
  res.end = () => { res.done?.(); return res }
  return res
}
async function hit(path, query = {}, method = 'GET') {
  const res = fakeRes()
  const finished = new Promise((r) => { res.done = r })
  const req = { method, path, query, url: path, headers: {}, get: () => undefined, header: () => undefined }
  await fns.api(req, res)
  await finished
  return { status: res.statusCode, headers: res.headers, json: res.body ? JSON.parse(res.body) : null }
}

test('REST API over the real handler: resources hide comments and content', async () => {
  const out = await hit('/api/resources')
  assert.equal(out.status, 200)
  assert.equal(out.json.data[0].title, 'Build a rain gauge')
  assert.deepEqual(out.json.data[0].rating, { average: 4, count: 1 })
  assert.equal(out.json.data[0].createdAt, '2026-10-01T00:00:00.000Z')
  const raw = JSON.stringify(out.json)
  assert.ok(!raw.includes('secret comment') && !raw.includes('Someone') && !raw.includes('record rainfall'))
  assert.equal(out.headers['Access-Control-Allow-Origin'], '*')
})

test('REST API over the real handler: venues, 404 and 405', async () => {
  assert.equal((await hit('/api/venues')).json.data[0].name, 'CERES')
  assert.equal((await hit('/api/missing')).status, 404)
  assert.equal((await hit('/api/resources', {}, 'POST')).status, 405)
})
