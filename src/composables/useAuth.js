import { computed, reactive, readonly } from 'vue'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile
} from 'firebase/auth'
import {
  collection,
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc
} from 'firebase/firestore'
import { COLLECTIONS, auth, db } from '@/services/firebase'
import { sanitiseText } from '@/services/security'

/**
 * Roles and their permissions (BR C.2, carried into version 3).
 *
 * Permissions are listed against the role rather than checked ad hoc, so a
 * page asks "can this user do X" instead of "is this user a coordinator".
 * Adding a role is a change to this object, not a hunt through components.
 */
export const ROLES = {
  learner: {
    id: 'learner',
    label: 'Community learner',
    can: ['library.view', 'resource.rate', 'resource.save', 'trip.plan', 'topics.subscribe']
  },
  educator: {
    id: 'educator',
    label: 'Educator',
    can: ['library.view', 'resource.create', 'resource.rate', 'resource.save', 'trip.plan']
  },
  coordinator: {
    id: 'coordinator',
    label: 'Program coordinator',
    // No resource.rate: coordinators moderate ratings, so they do not add
    // their own scores to the averages they are responsible for.
    can: [
      'library.view',
      'resource.create',
      'trip.plan',
      'ratings.moderate',
      'trips.view',
      'resource.manage',
      'users.manage',
      'email.send',
      'admin.view'
    ]
  }
}

export const DEFAULT_ROLE = 'learner'

/**
 * The roles a person may pick for themselves at sign up. Coordinator is never
 * in this list: only an existing coordinator can promote someone, and the
 * Firestore rules refuse a self assigned coordinator role as well.
 */
export const SELF_SERVICE_ROLES = ['learner', 'educator']

const state = reactive({
  /** The Firebase Auth user, trimmed to what the app actually displays. */
  account: null,
  /** The matching Firestore profile document, which carries the role. */
  profile: null,
  users: [],
  /**
   * True when someone is signed in but has no profile yet. This happens the
   * first time a person uses Google, which skips our registration form, so
   * they are asked to pick a role before going anywhere else.
   */
  needsRole: false,
  ready: false,
  error: ''
})

let readyPromise = null
/** The Firebase user behind state.account, kept for chooseRole(). */
let signedInUser = null
let unsubscribeUsers = null

/**
 * Resolves once Firebase has told us whether a session exists.
 *
 * This matters more than it looks. onAuthStateChanged fires asynchronously
 * after page load, so without waiting the router guard would run while
 * currentUser is still null and bounce a signed in user to the login page on
 * every refresh. The guard awaits this before deciding anything.
 */
function init() {
  if (readyPromise) return readyPromise

  readyPromise = new Promise((resolve) => {
    onAuthStateChanged(auth, async (user) => {
      if (user) {
        await syncProfile(user)
      } else {
        signedInUser = null
        state.account = null
        state.profile = null
        state.needsRole = false
        stopWatchingUsers()
      }

      state.ready = true
      resolve()
    })
  })

  return readyPromise
}

/**
 * Auth holds the credentials; Firestore holds everything else about a person.
 *
 * Loads the signed in person's profile. If there is none (a first Google
 * sign in never touches our registration form), nothing is created here:
 * needsRole is set instead and the router sends them to the choose role page,
 * so a Google user picks learner or educator just like someone registering.
 *
 * Called from the auth listener and straight after a Google sign in, so the
 * page they land on already knows whether a role is needed.
 */
async function syncProfile(user) {
  signedInUser = user
  state.account = {
    id: user.uid,
    email: user.email,
    name: user.displayName || user.email.split('@')[0]
  }
  const snapshot = await getDoc(doc(db, COLLECTIONS.users, user.uid))

  if (snapshot.exists()) {
    state.profile = { id: snapshot.id, ...snapshot.data() }
    state.needsRole = false
    watchUsersIfPermitted()
    return
  }

  // register() may have saved the profile while this read was in flight.
  if (state.profile?.id === user.uid) return

  state.profile = null
  state.needsRole = true
}

/** First Google sign in: save the profile with the role the person picked. */
async function chooseRole(requestedRole) {
  const user = signedInUser
  if (!user || !state.needsRole) return { ok: false, message: 'Sign in first.' }
  if (!SELF_SERVICE_ROLES.includes(requestedRole)) {
    return { ok: false, message: 'Choose one of the listed roles.' }
  }

  const profile = {
    name: sanitiseText(user.displayName || user.email.split('@')[0], 60),
    email: user.email.toLowerCase(),
    role: requestedRole,
    createdAt: serverTimestamp()
  }
  try {
    await setDoc(doc(db, COLLECTIONS.users, user.uid), profile)
  } catch {
    return { ok: false, message: 'Could not save your role. Check your connection and try again.' }
  }
  state.profile = { id: user.uid, ...profile }
  state.needsRole = false
  return { ok: true }
}

const currentUser = computed(() => {
  if (!state.account) return null
  return {
    id: state.account.id,
    email: state.account.email,
    name: state.profile?.name || state.account.name,
    role: state.profile?.role || DEFAULT_ROLE,
    topics: state.profile?.topics || []
  }
})

const isAuthenticated = computed(() => currentUser.value !== null)

// No permissions at all until a first time Google user has picked a role.
const role = computed(() =>
  currentUser.value && !state.needsRole ? ROLES[currentUser.value.role] : null
)

function can(permission) {
  return Boolean(role.value?.can.includes(permission))
}

/** The account list is only loaded for people allowed to see it. */
function watchUsersIfPermitted() {
  if (!can('users.manage') || unsubscribeUsers) return

  unsubscribeUsers = onSnapshot(collection(db, COLLECTIONS.users), (snapshot) => {
    state.users = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }))
  })
}

function stopWatchingUsers() {
  if (unsubscribeUsers) unsubscribeUsers()
  unsubscribeUsers = null
  state.users = []
}

const allUsers = computed(() => state.users)

/**
 * Firebase error codes are not written for people, so they are translated
 * into something a user can act on, and mapped to the field at fault.
 */
function describe(error) {
  const map = {
    'auth/email-already-in-use': { field: 'email', message: 'An account already exists for that address.' },
    'auth/invalid-email': { field: 'email', message: 'That is not a valid email address.' },
    'auth/weak-password': { field: 'password', message: 'Firebase rejected that password as too weak.' },
    'auth/invalid-credential': { field: 'password', message: 'Email or password is incorrect.' },
    'auth/user-not-found': { field: 'password', message: 'Email or password is incorrect.' },
    'auth/wrong-password': { field: 'password', message: 'Email or password is incorrect.' },
    'auth/too-many-requests': { field: 'password', message: 'Too many attempts. Wait a moment and try again.' },
    'auth/popup-closed-by-user': { field: 'form', message: 'The Google sign in window was closed.' },
    'auth/cancelled-popup-request': { field: 'form', message: 'Another sign in window is already open.' },
    'auth/popup-blocked': { field: 'form', message: 'Your browser blocked the sign in window. Allow pop ups for this site and try again.' },
    'auth/operation-not-allowed': {
      field: 'form',
      message: 'That sign in method is not enabled for this project yet.'
    },
    'auth/unauthorized-domain': {
      field: 'form',
      message: 'This domain is not on the Firebase authorised domains list.'
    },
    'auth/account-exists-with-different-credential': {
      field: 'email',
      message: 'An account with that email already exists using a different sign in method.'
    },
    'auth/network-request-failed': { field: 'form', message: 'No connection. Check your network and try again.' }
  }

  // Falling back to a generic message hides the cause, so the raw code is kept
  // visible. It is not pretty, but an unmapped failure that says nothing is
  // worse than one that says auth/operation-not-allowed.
  return (
    map[error.code] || {
      field: 'form',
      message: `Sign in failed (${error.code || 'unknown error'}).`
    }
  )
}

/** Registration (BR D.1). */
async function register({ name, email, password, role: requestedRole }) {
  if (!SELF_SERVICE_ROLES.includes(requestedRole)) {
    return { ok: false, field: 'role', message: 'Choose one of the listed roles.' }
  }

  try {
    const credential = await createUserWithEmailAndPassword(auth, email.trim(), password)
    const cleanName = sanitiseText(name, 60)

    await updateProfile(credential.user, { displayName: cleanName })
    await setDoc(doc(db, COLLECTIONS.users, credential.user.uid), {
      name: cleanName,
      email: credential.user.email.toLowerCase(),
      role: requestedRole,
      createdAt: serverTimestamp()
    })

    state.profile = { id: credential.user.uid, name: cleanName, role: requestedRole }
    state.needsRole = false
    return { ok: true }
  } catch (error) {
    return { ok: false, ...describe(error) }
  }
}

/** Email and password sign in (BR D.1). */
async function login({ email, password }) {
  try {
    await signInWithEmailAndPassword(auth, email.trim(), password)
    return { ok: true }
  } catch (error) {
    return { ok: false, ...describe(error) }
  }
}

/** Google sign in, the second external provider (BR D.1). */
async function loginWithGoogle() {
  try {
    const credential = await signInWithPopup(auth, new GoogleAuthProvider())
    await syncProfile(credential.user)
    return { ok: true, needsRole: state.needsRole }
  } catch (error) {
    return { ok: false, ...describe(error) }
  }
}

async function resetPassword(email) {
  try {
    await sendPasswordResetEmail(auth, email.trim())
    return { ok: true }
  } catch (error) {
    return { ok: false, ...describe(error) }
  }
}

async function logout() {
  stopWatchingUsers()
  await signOut(auth)
}

/**
 * Topics a learner wants email alerts for. Stored on their own profile, which
 * is what the Cloud Function reads when a new resource is added.
 */
async function setTopics(topics) {
  if (!currentUser.value || !can('topics.subscribe')) return false
  const clean = [...new Set(topics.map((t) => sanitiseText(t, 40)).filter(Boolean))].slice(0, 10)
  await updateDoc(doc(db, COLLECTIONS.users, currentUser.value.id), { topics: clean })
  state.profile = { ...state.profile, topics: clean }
  return true
}

/** Coordinator only. Firestore rules enforce the same restriction server side. */
async function setRole(userId, nextRole) {
  if (!can('users.manage') || !ROLES[nextRole]) return false
  if (userId === currentUser.value?.id) return false

  await updateDoc(doc(db, COLLECTIONS.users, userId), { role: nextRole })
  return true
}

export function useAuth() {
  return {
    state: readonly(state),
    currentUser,
    isAuthenticated,
    role,
    allUsers,
    can,
    init,
    register,
    login,
    loginWithGoogle,
    chooseRole,
    resetPassword,
    logout,
    setRole,
    setTopics
  }
}
