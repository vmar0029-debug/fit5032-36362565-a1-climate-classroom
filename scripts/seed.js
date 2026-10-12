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
  { email: 'coordinator@climateclassroom.org', password: 'Coordinator1', name: 'Prayaksha Bendadi', role: 'coordinator' },
  { email: 'educator@climateclassroom.org', password: 'Educator1', name: 'TiruChander Chilukuri', role: 'educator' },
  { email: 'mohit@climateclassroom.org', password: 'Educator1', name: 'Mohit Sharma', role: 'educator' },
  { email: 'gani@climateclassroom.org', password: 'Educator1', name: 'Gani Abdul', role: 'educator' },
  { email: 'adithi@climateclassroom.org', password: 'Educator1', name: 'Adithi Reddy', role: 'educator' },
  { email: 'learner@climateclassroom.org', password: 'Learner1', name: 'Dhruv Shaganti', role: 'learner', topics: ['Water', 'Energy'] }
]

// Demo accounts from earlier versions of this seed. Re-running the seed
// removes them, with their profiles, ratings and trips, so old names do not
// linger in the tables after the demo cast changes.
const RETIRED_EMAILS = [
  'marcus@climateclassroom.org',
  'aisha@climateclassroom.org',
  'ellie@climateclassroom.org',
  'dhruv@climateclassroom.org'
]

// Activities the demo learner has saved for later, so their screen has content.
const LEARNER_SAVES = ['2', '6']

async function retireAccount(email) {
  let user
  try {
    user = await auth.getUserByEmail(email)
  } catch {
    return false
  }
  for (const name of ['ratings', 'trips', 'saves']) {
    const owned = await db.collection(name).where('userId', '==', user.uid).get()
    if (!owned.empty) {
      const batch = db.batch()
      owned.forEach((d) => batch.delete(d.ref))
      await batch.commit()
    }
  }
  await db.collection('users').doc(user.uid).delete()
  await auth.deleteUser(user.uid)
  return true
}

const RESOURCES = JSON.parse(readFileSync(new URL('../public/data/resources.json', import.meta.url), 'utf8'))
const RATINGS = JSON.parse(readFileSync(new URL('../public/data/ratings.json', import.meta.url), 'utf8'))
const LOCATIONS = JSON.parse(readFileSync(new URL('../public/data/locations.json', import.meta.url), 'utf8'))

async function ensureAccount({ email, password, name, role, topics }) {
  let user
  try {
    user = await auth.getUserByEmail(email)
  } catch {
    user = await auth.createUser({ email, password, displayName: name })
  }
  // An existing account keeps its password but picks up a changed name.
  if (user.displayName !== name) await auth.updateUser(user.uid, { displayName: name })

  await db.collection('users').doc(user.uid).set(
    {
      name,
      email: email.toLowerCase(),
      role,
      ...(topics ? { topics } : {}),
      createdAt: FieldValue.serverTimestamp()
    },
    { merge: true }
  )

  return user.uid
}

async function run() {
  console.log(`Seeding project "${PROJECT_ID}"${usingEmulator ? ' (emulator)' : ''}`)

  for (const email of RETIRED_EMAILS) {
    if (await retireAccount(email)) console.log(`  removed  ${email}`)
  }

  const uids = {}
  for (const account of ACCOUNTS) {
    uids[account.email] = await ensureAccount(account)
    console.log(`  account  ${account.email} -> ${account.role}`)
  }

  const coordinatorUid = uids['coordinator@climateclassroom.org']
  const educatorUids = ACCOUNTS.filter((a) => a.role === 'educator').map((a) => uids[a.email])
  // Everyone except the coordinator rates: coordinators moderate instead.
  const raterUids = ACCOUNTS.filter((a) => a.role !== 'coordinator').map((a) => uids[a.email])
  const learnerUid = uids['learner@climateclassroom.org']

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

  // Titles for guests. The syncPublicTitle function keeps these in step from
  // now on; writing them here also backfills resources added before it.
  const allResources = await db.collection('resources').get()
  const titleBatch = db.batch()
  allResources.forEach((d) => {
    const r = d.data()
    titleBatch.set(db.collection('publicTitles').doc(d.id), {
      title: r.title || 'Untitled',
      topic: r.topic || '',
      createdAt: r.createdAt || FieldValue.serverTimestamp()
    })
  })
  await titleBatch.commit()
  console.log(`  titles   ${allResources.size} (guest view)`)

  // Clear the demo accounts' old ratings first. The spread across accounts can
  // change between runs, and a leftover rating would keep an old userName.
  const oldRatings = await db.collection('ratings').where('userId', 'in', [...raterUids, coordinatorUid]).get()
  if (!oldRatings.empty) {
    const clear = db.batch()
    oldRatings.forEach((d) => clear.delete(d.ref))
    await clear.commit()
  }

  // One rating per account per resource, so seeded ratings are spread across
  // the educator accounts rather than all belonging to one person.
  const ratingBatch = db.batch()
  const used = new Set()
  let written = 0

  // Who owns each resource, so nobody is given a rating on their own one.
  const ownerOf = {}
  RESOURCES.forEach((item, index) => {
    ownerOf[String(item.id)] = index % 2 === 0 ? coordinatorUid : educatorUids[index % educatorUids.length]
  })

  for (const rating of RATINGS) {
    let uid = raterUids[written % raterUids.length]
    if (uid === ownerOf[String(rating.resourceId)]) uid = raterUids[(written + 1) % raterUids.length]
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

  const saveBatch = db.batch()
  for (const resourceId of LEARNER_SAVES) {
    saveBatch.set(db.collection('saves').doc(`${learnerUid}_${resourceId}`), {
      userId: learnerUid,
      resourceId,
      createdAt: FieldValue.serverTimestamp()
    })
  }
  await saveBatch.commit()
  console.log(`  saves    ${LEARNER_SAVES.length} for the demo learner`)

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
