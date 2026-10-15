import { createRouter, createWebHashHistory } from 'vue-router'
import LibraryView from '@/views/LibraryView.vue'
import { useAuth } from '@/composables/useAuth'

/**
 * Routes carry their own access rules in meta, so authorisation is declared in
 * one place rather than scattered through components:
 *
 *   requiresAuth  the visitor must be signed in
 *   requires      a named permission the visitor's role must include
 *   guestOnly     signed in users are redirected away (login, register)
 */
const routes = [
  {
    path: '/',
    name: 'library',
    component: LibraryView,
    meta: { title: 'Library' }
  },
  {
    // Home page for visitors who are not signed in. Signed in people are
    // sent to the library instead (see the guard below).
    path: '/welcome',
    name: 'welcome',
    component: () => import('@/views/LandingView.vue'),
    meta: { title: 'Welcome', landing: true }
  },
  {
    // Old guest library address. The library is for members now, so this
    // needs an account and simply shows the library.
    path: '/library',
    name: 'browse',
    redirect: { name: 'library' }
  },
  {
    path: '/resource/:id',
    name: 'resource',
    component: () => import('@/views/ResourceDetailView.vue'),
    props: true,
    // Guests see titles in the library; opening one needs an account.
    meta: { title: 'Resource', requiresAuth: true }
  },
  {
    // Links in alert emails point here. Unlike /resource/:id this needs a
    // signed in user: the guard sends visitors to sign in first, and once
    // they are in, this hands over to the normal resource page.
    path: '/r/:id',
    name: 'resource-link',
    component: () => import('@/views/ResourceDetailView.vue'),
    meta: { title: 'Resource', requiresAuth: true },
    beforeEnter: (to) => ({ name: 'resource', params: { id: to.params.id }, replace: true })
  },
  {
    path: '/venues',
    name: 'venues',
    component: () => import('@/views/VenuesView.vue'),
    meta: { title: 'Plan an excursion', requiresAuth: true }
  },
  {
    path: '/contribute',
    name: 'contribute',
    component: () => import('@/views/ContributeView.vue'),
    meta: { title: 'Share a resource', requiresAuth: true, requires: 'resource.create' }
  },
  {
    path: '/dashboard',
    name: 'dashboard',
    component: () => import('@/views/DashboardView.vue'),
    meta: { title: 'My dashboard', requiresAuth: true }
  },
  {
    path: '/admin',
    name: 'admin',
    component: () => import('@/views/AdminView.vue'),
    meta: { title: 'Admin', requiresAuth: true, requires: 'admin.view' }
  },
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/LoginView.vue'),
    meta: { title: 'Sign in', guestOnly: true }
  },
  {
    path: '/register',
    name: 'register',
    component: () => import('@/views/RegisterView.vue'),
    meta: { title: 'Create an account', guestOnly: true }
  },
  {
    // First Google sign in: the person picks learner or educator here before
    // using the app. The guard below keeps them here until they do.
    path: '/choose-role',
    name: 'choose-role',
    component: () => import('@/views/ChooseRoleView.vue'),
    meta: { title: 'Choose your role', requiresAuth: true }
  },
  {
    // Documentation and a live console for the public REST API. Public on
    // purpose, like the API itself.
    path: '/developers',
    name: 'developers',
    component: () => import('@/views/DevelopersView.vue'),
    meta: { title: 'Open data API' }
  },
  {
    path: '/denied',
    name: 'denied',
    component: () => import('@/views/DeniedView.vue'),
    meta: { title: 'Access denied' }
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('@/views/NotFoundView.vue'),
    meta: { title: 'Page not found' }
  }
]

const router = createRouter({
  // Hash history keeps deep links working on any static host with no rewrite
  // rules, which suits a small not for profit deployment.
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior: (to, from, saved) => saved || { top: 0 }
})

/**
 * The guard is the actual access control (BR C.2). Hiding a link in the nav is
 * presentation, not security: without this, typing /manage into the address bar
 * would open the page.
 */
router.beforeEach(async (to) => {
  const { init, isAuthenticated, can, state } = useAuth()
  await init()

  // A first time Google user has no role yet, so they choose one before
  // anything else. Public pages like the API docs stay open.
  if (state.needsRole && isAuthenticated.value) {
    if (to.name === 'choose-role' || to.name === 'developers') return true
    const redirect = to.query.redirect || (to.meta.requiresAuth ? to.fullPath : undefined)
    return { name: 'choose-role', query: redirect ? { redirect } : {} }
  }
  if (to.name === 'choose-role') return { name: 'dashboard' }

  // Guests arriving at the home page see the welcome page first.
  if (to.name === 'library' && !isAuthenticated.value) {
    return { name: 'welcome' }
  }

  // Signed in people do not need the welcome page.
  if (to.meta.landing && isAuthenticated.value) {
    return { name: 'library' }
  }

  if (to.meta.guestOnly && isAuthenticated.value) {
    return { name: 'dashboard' }
  }

  if (to.meta.requiresAuth && !isAuthenticated.value) {
    // Remember where they were heading so login can send them back.
    return { name: 'login', query: { redirect: to.fullPath } }
  }

  if (to.meta.requires && !can(to.meta.requires)) {
    return { name: 'denied', query: { from: to.fullPath } }
  }

  return true
})

/**
 * After a new deploy, a tab that was already open still runs the old code and
 * asks for page files (like AdminView-<oldhash>.js) that no longer exist, so
 * clicking a link silently does nothing. When that happens, reload once at
 * the page the person wanted, which fetches the new version.
 */
router.onError((error, to) => {
  const stale = /dynamically imported module|Importing a module script failed|Failed to fetch|Loading chunk/i
  if (!stale.test(String(error?.message || error))) return
  const key = 'cc-reloaded-for'
  try {
    if (sessionStorage.getItem(key) === to.fullPath) return // already tried once
    sessionStorage.setItem(key, to.fullPath)
  } catch {
    // storage unavailable: still reload, the browser will not loop on success
  }
  window.location.assign(router.resolve(to).href)
  window.location.reload()
})

router.afterEach((to) => {
  document.title = to.meta.title
    ? `${to.meta.title} | Climate Classroom`
    : 'Climate Classroom'
})

export default router
