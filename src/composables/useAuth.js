import { computed, reactive, readonly } from 'vue'
import { load, remove, save } from '@/services/storage'
import { createSalt, hashPassword, safeEqual, sanitiseText } from '@/services/security'

const USERS_KEY = 'cc:users'
const SESSION_KEY = 'cc:session'

/**
 * The two roles the application recognises (BR C.2).
 *
 * An educator uses the library and contributes to it. A coordinator also
 * manages the library and can see every account. Permissions are listed
 * against the role rather than checked ad hoc in components, so a page can ask
 * "can this user do X" instead of "is this user a coordinator".
 */
export const ROLES = {
  educator: {
    id: 'educator',
    label: 'Educator',
    can: ['library.view', 'resource.create', 'resource.rate']
  },
  coordinator: {
    id: 'coordinator',
    label: 'Program coordinator',
    can: ['library.view', 'resource.create', 'resource.rate', 'resource.manage', 'users.manage']
  }
}

const state = reactive({
  users: load(USERS_KEY, []),
  currentUserId: load(SESSION_KEY, null),
  ready: false
})

/**
 * init() is called from two places: the router guard and App.vue's onMounted.
 * Because seeding is asynchronous, two concurrent calls could both get past a
 * simple boolean check and seed twice. Holding the promise makes the second
 * caller await the first instead of starting its own run.
 */
let initPromise = null

const currentUser = computed(
  () => state.users.find((u) => u.id === state.currentUserId) || null
)

const isAuthenticated = computed(() => currentUser.value !== null)

const role = computed(() => (currentUser.value ? ROLES[currentUser.value.role] : null))

/** Permission check used by both the router guards and the templates. */
function can(permission) {
  return Boolean(role.value?.can.includes(permission))
}

function persistUsers() {
  save(USERS_KEY, state.users)
}

/**
 * Seeds one coordinator account the first time the app runs, so the role based
 * access control can be demonstrated without registering two accounts by hand.
 * The credentials are deliberately visible: this is demonstration data in a
 * client side app, not a secret, and treating it as one would be misleading.
 */
async function seedCoordinator() {
  if (state.users.length > 0) return
  const salt = createSalt()
  state.users.push({
    id: 'user-seed-coordinator',
    name: 'Program coordinator',
    email: 'coordinator@climateclassroom.org',
    role: 'coordinator',
    salt,
    passwordHash: await hashPassword('Coordinator1', salt),
    createdAt: new Date().toISOString()
  })
  persistUsers()
}

async function init() {
  if (state.ready) return
  if (!initPromise) {
    initPromise = (async () => {
      await seedCoordinator()
      state.ready = true
    })()
  }
  return initPromise
}

/** Registration (BR C.1). Returns { ok } or { ok: false, field, message }. */
async function register({ name, email, password, role: requestedRole }) {
  const cleanName = sanitiseText(name, 60)
  const cleanEmail = sanitiseText(email, 120).toLowerCase()

  if (!ROLES[requestedRole]) {
    return { ok: false, field: 'role', message: 'Choose one of the listed roles.' }
  }

  if (state.users.some((u) => u.email === cleanEmail)) {
    return { ok: false, field: 'email', message: 'An account already exists for that address.' }
  }

  const salt = createSalt()
  const user = {
    id: `user-${crypto.randomUUID()}`,
    name: cleanName,
    email: cleanEmail,
    role: requestedRole,
    salt,
    passwordHash: await hashPassword(password, salt),
    createdAt: new Date().toISOString()
  }

  state.users.push(user)
  persistUsers()
  startSession(user.id)
  return { ok: true, user }
}

/** Login (BR C.1). */
async function login({ email, password }) {
  const cleanEmail = sanitiseText(email, 120).toLowerCase()
  const user = state.users.find((u) => u.email === cleanEmail)

  // The same message either way, so the form cannot be used to discover which
  // addresses have accounts.
  const failure = { ok: false, field: 'password', message: 'Email or password is incorrect.' }
  if (!user) return failure

  const attempt = await hashPassword(password, user.salt)
  if (!safeEqual(attempt, user.passwordHash)) return failure

  startSession(user.id)
  return { ok: true, user }
}

function startSession(userId) {
  state.currentUserId = userId
  save(SESSION_KEY, userId)
}

function logout() {
  state.currentUserId = null
  remove(SESSION_KEY)
}

/** Coordinator only: change another account's role. */
function setRole(userId, nextRole) {
  if (!can('users.manage') || !ROLES[nextRole]) return false
  const user = state.users.find((u) => u.id === userId)
  if (!user || user.id === state.currentUserId) return false
  user.role = nextRole
  persistUsers()
  return true
}

const allUsers = computed(() =>
  state.users.map(({ id, name, email, role: r, createdAt }) => ({
    id,
    name,
    email,
    role: r,
    createdAt
  }))
)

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
    logout,
    setRole
  }
}
