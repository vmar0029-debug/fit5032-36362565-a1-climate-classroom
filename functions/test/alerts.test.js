import { test } from 'node:test'
import assert from 'node:assert/strict'
import { appLinks, buildAlert, escapeHtml, pickRecipients } from '../lib/alerts.js'

const resource = {
  id: 'r1',
  title: 'Rain <script>alert(1)</script> gauge',
  summary: 'Build & read a gauge.',
  topic: 'Water',
  level: 4,
  minutes: 40,
  contributor: 'Mohit Sharma',
  contributorId: 'author'
}

test('picks only subscribed learners with valid emails, once each, never the author', () => {
  const users = [
    { id: 'a', role: 'learner', topics: ['Water'], email: 'A@x.org', name: 'Ann' },
    { id: 'b', role: 'learner', topics: ['Energy'], email: 'b@x.org' },
    { id: 'c', role: 'educator', topics: ['Water'], email: 'c@x.org' },
    { id: 'd', role: 'coordinator', topics: ['Water'], email: 'd@x.org' },
    { id: 'e', role: 'learner', topics: ['Water'], email: 'not-an-email' },
    { id: 'f', role: 'learner', topics: ['Water'], email: 'a@x.org' },
    { id: 'author', role: 'learner', topics: ['Water'], email: 'me@x.org' },
    { id: 'g', role: 'learner', email: 'g@x.org' },
    { id: 'h', role: 'learner', topics: ['Water'], email: 'h@x.org', name: '' }
  ]
  const got = pickRecipients(users, resource)
  assert.deepEqual(got.map((r) => r.email), ['a@x.org', 'h@x.org'])
  assert.equal(got[0].name, 'Ann')
  assert.equal(got[1].name, 'there')
})

test('escapes HTML from user content', () => {
  assert.equal(escapeHtml('<b>"x" & \'y\'</b>'), '&lt;b&gt;&quot;x&quot; &amp; &#39;y&#39;&lt;/b&gt;')
  const mail = buildAlert(resource, { name: '<Ann>', email: 'a@x.org' }, 'https://app.example/')
  assert.ok(!mail.html.includes('<script>'))
  assert.ok(mail.html.includes('&lt;script&gt;'))
  assert.ok(mail.html.includes('&lt;Ann&gt;'))
  assert.ok(mail.subject.startsWith('New on Climate Classroom:'))
  assert.ok(mail.text.includes('https://app.example/#/r/r1'))
  assert.ok(mail.text.includes('https://app.example/#/dashboard'))
})

test('builds clean links and file names', () => {
  assert.deepEqual(appLinks('https://x.app///', 'a b'), {
    resource: 'https://x.app/#/r/a%20b',
    dashboard: 'https://x.app/#/dashboard'
  })
})
