// Build-time entry (see build/prerender.js): renders one public page to HTML, without a browser,
// so search engines get its content without running JavaScript. In the browser the app is
// mounted over it (src/main.js) and works as before.
import { createSSRApp } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createMemoryHistory, createRouter } from 'vue-router'
import App from './App.vue'
import { headOf, routes } from './router/routes'
import { loadLegalPages } from './legal'

export { PRERENDERED } from './router/routes'

/** The legal pages this build publishes (public/legal/pages.json), read through the given fetch. */
export const legalPages = fetchFn => loadLegalPages(fetchFn)

/**
 * The page at [path]: its rendered body, its head (headOf), the name of its route, and the
 * source modules it used (for the CSS and JavaScript chunks to link, see build/prerender.js).
 */
export async function render (path) {
  const router = createRouter({ history: createMemoryHistory(), routes })
  const app = createSSRApp(App).use(router)
  await router.push(path)
  await router.isReady()
  const route = router.currentRoute.value
  const context = {}
  const html = await renderToString(app, context)
  return { html, head: headOf(route), name: route.name, modules: [...(context.modules || [])] }
}
