/**
 * Seeds Firestore with the starting catalogue, a coordinator account and some
 * ratings, so a fresh project is not an empty page.
 *
 * Run against the emulator:
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
 *   FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
 *   node scripts/seed.js
 *
 * Run against the real project:
 *   GOOGLE_APPLICATION_CREDENTIALS=./service-account.json node scripts/seed.js
 *
 * The Admin SDK bypasses security rules by design, which is what makes seeding
 * possible without weakening the rules for everyone else.
 */
import { readFileSync } from 'node:fs'
import { initializeApp, cert, applicationDefault } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore, FieldValue } from 'firebase-admin/firestore'

const PROJECT_ID = process.env.GCLOUD_PROJECT || process.env.VITE_FIREBASE_PROJECT_ID || 'demo-climate'
const usingEmulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST)

initializeApp(
  usingEmulator
    ? { projectId: PROJECT_ID }
    : process.env.GOOGLE_APPLICATION_CREDENTIALS
      ? { credential: cert(JSON.parse(readFileSync(process.env.GOOGLE_APPLICATION_CREDENTIALS, 'utf8'))) }
      : { credential: applicationDefault(), projectId: PROJECT_ID }
)

const db = getFirestore()
const auth = getAuth()

const ACCOUNTS = [
  { email: 'coordinator@climateclassroom.org', password: 'Coordinator1', name: 'Priya Nair', role: 'coordinator' },
  { email: 'educator@climateclassroom.org', password: 'Educator1', name: 'Tom Hale', role: 'educator' },
  { email: 'marcus@climateclassroom.org', password: 'Educator1', name: 'Marcus Lee', role: 'educator' },
  { email: 'aisha@climateclassroom.org', password: 'Educator1', name: 'Aisha Khan', role: 'educator' },
  { email: 'ellie@climateclassroom.org', password: 'Educator1', name: 'Ellie Roberts', role: 'educator' }
]

const RESOURCES = JSON.parse(readFileSync(new URL('../public/data/resources.json', import.meta.url), 'utf8'))
const RATINGS = JSON.parse(readFileSync(new URL('../public/data/ratings.json', import.meta.url), 'utf8'))
const LOCATIONS = JSON.parse(readFileSync(new URL('../public/data/locations.json', import.meta.url), 'utf8'))

async function ensureAccount({ email, password, name, role }) {
  let user
  try {
    user = await auth.getUserByEmail(email)
  } catch {
    user = await auth.createUser({ email, password, displayName: name })
  }

  await db.collection('users').doc(user.uid).set(
    { name, email: email.toLowerCase(), role, createdAt: FieldValue.serverTimestamp() },
    { merge: true }
  )

  return user.uid
}

async function run() {
  console.log(`Seeding project "${PROJECT_ID}"${usingEmulator ? ' (emulator)' : ''}`)

  const uids = {}
  for (const account of ACCOUNTS) {
    uids[account.email] = await ensureAccount(account)
    console.log(`  account  ${account.email} -> ${account.role}`)
  }

  const coordinatorUid = uids['coordinator@climateclassroom.org']
  const educatorUids = ACCOUNTS.filter((a) => a.role === 'educator').map((a) => uids[a.email])

  // Resources keep their original numeric ids as document ids, so the seeded
  // ratings below still point at the right ones.
  const resourceBatch = db.batch()
  RESOURCES.forEach((item, index) => {
    const owner = index % 2 === 0 ? coordinatorUid : educatorUids[index % educatorUids.length]
    resourceBatch.set(db.collection('resources').doc(String(item.id)), {
      title: item.title,
      summary: item.summary,
      topic: item.topic,
      level: item.level,
      minutes: item.minutes,
      contributor: item.contributor,
      contributorId: owner,
      createdAt: FieldValue.serverTimestamp()
    })
  })
  await resourceBatch.commit()
  console.log(`  resources ${RESOURCES.length}`)

  // One rating per account per resource, so seeded ratings are spread across
  // the educator accounts rather than all belonging to one person.
  const ratingBatch = db.batch()
  const used = new Set()
  let written = 0

  for (const rating of RATINGS) {
    const uid = educatorUids[written % educatorUids.length]
    const id = `${uid}_${rating.resourceId}`
    if (used.has(id)) continue
    used.add(id)

    ratingBatch.set(db.collection('ratings').doc(id), {
      resourceId: String(rating.resourceId),
      userId: uid,
      userName: ACCOUNTS.find((a) => uids[a.email] === uid).name,
      score: rating.score,
      comment: rating.comment,
      createdAt: FieldValue.serverTimestamp()
    })
    written += 1
  }
  await ratingBatch.commit()
  console.log(`  ratings  ${written}`)

  // Excursion venues for the map (BR E.2). Fixed ids, so re-running the seed
  // updates them rather than adding duplicates.
  const locationBatch = db.batch()
  for (const { id, ...venue } of LOCATIONS) {
    locationBatch.set(db.collection('locations').doc(id), {
      ...venue,
      addedBy: coordinatorUid,
      createdAt: FieldValue.serverTimestamp()
    })
  }
  await locationBatch.commit()
  console.log(`  locations ${LOCATIONS.length}`)

  console.log('Done.')
}

run().catch((error) => {
  console.error('Seed failed:', error.message)
  process.exit(1)
})
