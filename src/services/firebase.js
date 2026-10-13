import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore'
import { connectFunctionsEmulator, getFunctions } from 'firebase/functions'

/**
 * Firebase initialisation.
 *
 * Every value comes from environment variables rather than being written into
 * the source, so no key is committed to the repository (BR C.4). Vite only
 * exposes variables prefixed with VITE_, and these particular values are
 * designed to be public: a Firebase web config identifies the project, it does
 * not authorise anything. What actually protects the data is the Firestore
 * security rules and the Auth session, not the secrecy of this config.
 *
 * Keys that genuinely must stay secret, such as the SendGrid and Gemini API
 * keys, are never in this file. They live in the Cloud Functions environment
 * where the browser cannot reach them.
 */
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID
}

/** Fails loudly at startup rather than mysteriously on the first query. */
const missing = Object.entries(firebaseConfig)
  .filter(([, value]) => !value)
  .map(([key]) => key)

if (missing.length > 0) {
  throw new Error(
    `Firebase config is incomplete. Missing: ${missing.join(', ')}. ` +
      'Copy .env.example to .env and fill in the values from the Firebase console.'
  )
}

export const app = initializeApp(firebaseConfig)
export const auth = getAuth(app)
export const db = getFirestore(app)
// Same region as the functions themselves (functions/index.js). Without it
// the SDK calls us-central1 and every call fails with not-found.
export const functions = getFunctions(app, 'australia-southeast1')

/**
 * Point at the local emulator suite during development.
 *
 * This keeps test accounts, test data and test emails out of the real project,
 * which matters once Cloud Functions start sending real email through SendGrid.
 */
if (import.meta.env.VITE_USE_EMULATORS === 'true') {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  connectFunctionsEmulator(functions, '127.0.0.1', 5001)
}

/** Collection names in one place, so a typo cannot silently create a new one. */
export const COLLECTIONS = {
  users: 'users',
  resources: 'resources',
  ratings: 'ratings',
  locations: 'locations',
  trips: 'trips',
  saves: 'saves',
  emailLog: 'emailLog',
  publicTitles: 'publicTitles'
}
