import { createRouter, createWebHistory } from 'vue-router'
import { applyHead, routes } from './routes'

export { PUBLIC_ROUTES } from './routes'

// Links from before the switch to real paths (/#/reset?token=… in emails already sent,
// bookmarks) are rewritten to /reset?token=… before the router reads the URL.
if (window.location.hash.startsWith('#/')) {
  window.history.replaceState(null, '', window.location.hash.slice(1))
}

// Real paths, so search engines see each public page; nginx serves the page rendered at build
// time for the public ones, the app's page for the others and a 404 for anything else
// (see nginx.conf, keep both lists in step)
const router = createRouter({
  history: createWebHistory(),
  scrollBehavior (to, from, saved) {
    if (saved) return saved
    if (to.hash) return { el: to.hash, behavior: 'smooth' }
    return { top: 0 }
  },
  routes
})

// Each page's title, description, robots and canonical link, as in the pages rendered at build time
router.afterEach(to => applyHead(document, to, __SITE_URL__))

// Old-style links clicked inside a page (legal pages written with href="#/account")
window.addEventListener('hashchange', () => {
  if (window.location.hash.startsWith('#/')) router.replace(window.location.hash.slice(1))
})

export default router
