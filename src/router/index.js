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
    path: '/resource/:id',
    name: 'resource',
    component: () => import('@/views/ResourceDetailView.vue'),
    props: true,
    meta: { title: 'Resource' }
  },
  {
    path: '/venues',
    name: 'venues',
    component: () => import('@/views/VenuesView.vue'),
    meta: { title: 'Plan an excursion' }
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
  const { init, isAuthenticated, can } = useAuth()
  await init()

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

router.afterEach((to) => {
  document.title = to.meta.title
    ? `${to.meta.title} | Climate Classroom`
    : 'Climate Classroom'
})

export default router
