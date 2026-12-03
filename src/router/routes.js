import Login from '@/components/Login.vue'
// The landing page, in the main bundle: loading it on demand added a round trip before its API calls
import HomePage from '@/components/HomePage.vue'

// The routes, apart from the router itself: the browser uses them with its history (index.js),
// the build renders the public pages with them (src/prerender.js), without a browser.

// Pages reachable without being logged in
export const PUBLIC_ROUTES = ['home', 'legal', 'privacy', 'terms', 'login', 'register', 'verify', 'forgot', 'reset', 'not-found']

const SITE_NAME = 'Anonymous Simple Stats'

// Each page's <title>, meta description and robots, set by the router in the browser and written
// into the pages rendered at build time. noindex: worth nothing in search results (forms, links
// from emails), kept out of the index and the sitemap.
const page = (title, description, extra = {}) => ({ title: `${title} | ${SITE_NAME}`, description, ...extra })
const form = title => page(title, undefined, { noindex: true })

export const routes = [
  // The public presentation of the service
  {
    path: '/',
    name: 'home',
    component: HomePage,
    meta: page('Analytics anonymes pour apps Android et iOS',
      'Statistiques d\'écrans pour apps Android et iOS, anonymes par conception : écrans vus, durée des sessions et parcours, sans identifiant ni donnée personnelle.')
  },
  { path: '/login', name: 'login', component: Login, meta: form('Se connecter') },
  {
    path: '/legal',
    name: 'legal',
    component: () => import('@/components/LegalPage.vue'),
    props: { page: 'legal' },
    meta: page('Mentions légales', 'Mentions légales d\'Anonymous Simple Stats : éditeur du service, hébergeur et contact.')
  },
  {
    path: '/privacy',
    name: 'privacy',
    component: () => import('@/components/LegalPage.vue'),
    props: { page: 'privacy' },
    meta: page('Politique de confidentialité',
      'Ce que collecte Anonymous Simple Stats : des statistiques d\'écrans anonymes, sans identifiant, et les quelques données des comptes du dashboard.')
  },
  {
    path: '/terms',
    name: 'terms',
    component: () => import('@/components/LegalPage.vue'),
    props: { page: 'terms' },
    meta: page('Conditions d\'utilisation', 'Conditions d\'utilisation d\'Anonymous Simple Stats, de sa librairie et de son dashboard.')
  },
  { path: '/register', name: 'register', component: () => import('@/components/Register.vue'), meta: form('Créer un compte') },
  // Opened from the verification email: /verify?token=…
  { path: '/verify', name: 'verify', component: () => import('@/components/VerifyEmail.vue'), meta: form('Confirmation de l\'adresse') },
  { path: '/forgot', name: 'forgot', component: () => import('@/components/ForgotPassword.vue'), meta: form('Mot de passe oublié') },
  // Opened from the reset email: /reset?token=…
  { path: '/reset', name: 'reset', component: () => import('@/components/ResetPassword.vue'), meta: form('Nouveau mot de passe') },
  { path: '/apps', name: 'apps', component: () => import('@/components/AppsPage.vue') },
  // Loaded on demand, with the stats page
  { path: '/apps/:id', name: 'app', component: () => import('@/components/AppDetail.vue'), props: true },
  { path: '/account', name: 'account', component: () => import('@/components/AccountPage.vue') },
  // Old dashboard URL
  { path: '/stats', redirect: { name: 'apps' } },
  { path: '/:unknown(.*)*', name: 'not-found', component: () => import('@/components/NotFound.vue'), meta: form('Page introuvable') }
]

// Rendered at build time into their own HTML file, so search engines read them without running
// JavaScript (the legal ones only when the instance publishes them, see src/prerender.js).
// The pages with a token in their link (verify, reset) only make sense in the browser.
export const PRERENDERED = ['/', '/legal', '/privacy', '/terms', '/login', '/register', '/forgot']

/** The <title>, description, robots and canonical path of a resolved route. */
export function headOf (route) {
  const meta = route.meta || {}
  const indexable = PUBLIC_ROUTES.includes(route.name) && !meta.noindex
  return {
    title: meta.title || SITE_NAME,
    description: meta.description || null,
    noindex: !indexable,
    // One canonical address per indexable page
    canonical: indexable ? route.path : null
  }
}

/** Applies headOf(route) to the page in the browser, as the user moves from page to page. */
export function applyHead (doc, route, siteUrl) {
  const head = headOf(route)
  doc.title = head.title
  setTag(doc, 'meta[name="description"]', 'meta', { name: 'description' }, 'content', head.description)
  setTag(doc, 'meta[name="robots"]', 'meta', { name: 'robots' }, 'content', head.noindex ? 'noindex' : null)
  setTag(doc, 'link[rel="canonical"]', 'link', { rel: 'canonical' }, 'href',
    siteUrl && head.canonical ? siteUrl + head.canonical : null)
}

// Sets [attr] of the tag matching [selector] in <head>, creating it, or removes it when [value] is null
function setTag (doc, selector, tagName, attrs, attr, value) {
  let tag = doc.head.querySelector(selector)
  if (value == null) {
    tag?.remove()
    return
  }
  if (!tag) {
    tag = doc.createElement(tagName)
    for (const [name, v] of Object.entries(attrs)) tag.setAttribute(name, v)
    doc.head.appendChild(tag)
  }
  tag.setAttribute(attr, value)
}
