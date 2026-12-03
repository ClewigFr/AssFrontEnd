// Renders the public pages into their own HTML files after the build (see vite.config.js), so
// search engines read their content, title and canonical link without running JavaScript:
// a single index.html with an empty <div id="app"> made every page look like an empty copy of
// the home page. nginx serves /privacy from privacy.html (nginx.conf), and the app is mounted
// over the rendered page in the browser (src/main.js).
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'

const LEGAL = ['/legal', '/privacy', '/terms']
// The backend's public settings (GET /limits, /versions) shown in the pages: given up on after this
const API_TIMEOUT_MS = 5000

const attr = text => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const text = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')

/** The file a page is written to and served from (nginx: try_files $uri.html). */
export const fileOf = path => path === '/' ? 'index.html' : path.slice(1) + '.html'

/**
 * One page's HTML: the built index.html with the page's head (title, description, robots,
 * canonical, og:url; the hreflang alternates only on the home page, the only one with an English
 * version) and its rendered body. [path] null is the app's page for the routes not rendered here.
 */
export function pageHtml (template, { path, head, body = '', assets = [] }, siteUrl = '') {
  const home = path === '/'
  const setMeta = (html, pattern, tag) => html.replace(pattern, tag ? tag : '')
  let html = template.replace(/<title>[^<]*<\/title>/, `<title>${text(head.title)}</title>`)
  html = setMeta(html, /\n? *<meta name="description" content="[^"]*">/,
    head.description && `\n    <meta name="description" content="${attr(head.description)}">`)
  // The home page keeps its own link-preview texts
  if (!home) {
    html = setMeta(html, /<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${attr(head.title)}">`)
    html = setMeta(html, /\n? *<meta property="og:description" content="[^"]*">/,
      head.description && `\n    <meta property="og:description" content="${attr(head.description)}">`)
    html = html.replace(/\n? *<link rel="alternate" hreflang="[^"]*" href="[^"]*">/g, '')
  }
  const url = siteUrl && head.canonical ? siteUrl + head.canonical : null
  html = setMeta(html, /\n? *<meta property="og:url" content="[^"]*">/, url && `\n    <meta property="og:url" content="${attr(url)}">`)
  const extra = [
    head.noindex && '<meta name="robots" content="noindex">',
    url && `<link rel="canonical" href="${attr(url)}">`,
    ...assets.filter(file => !template.includes(`"/${file}"`)).map(file => file.endsWith('.css')
      ? `<link rel="stylesheet" crossorigin href="/${attr(file)}">`
      : `<link rel="modulepreload" crossorigin href="/${attr(file)}">`)
  ].filter(Boolean).map(tag => `  ${tag}\n  `).join('')
  if (extra) html = html.replace('</head>', `${extra}</head>`)
  return html.replace('<div id="app"></div>', `<div id="app">${body}</div>`)
}

// fetch as the pages see it while rendering: their relative URLs (legal/pages.json…) are files of
// the build, the API is asked once per address
function buildFetch (outDir, realFetch) {
  const answers = new Map()
  return async url => {
    const address = String(url)
    if (address.startsWith('/')) {
      try {
        return new Response(await readFile(join(outDir, address.split('?')[0])))
      } catch {
        return new Response(null, { status: 404 })
      }
    }
    if (!answers.has(address)) {
      answers.set(address, realFetch(address, { signal: AbortSignal.timeout(API_TIMEOUT_MS) })
        .then(async response => ({ status: response.status, headers: [...response.headers], body: await response.arrayBuffer() }))
        .catch(() => null))
    }
    const answer = await answers.get(address)
    if (!answer) throw new TypeError(`fetch failed: ${address}`)
    return new Response(answer.status === 204 ? null : answer.body, { status: answer.status, headers: answer.headers })
  }
}

// The legal pages only when this build publishes them (public/legal/pages.json): an instance can
// also mount them at run time, they are then served by the app's page, as before
async function pagesToRender (entry) {
  const legal = (await entry.legalPages(globalThis.fetch)).map(name => '/' + name)
  return entry.PRERENDERED.filter(path => !LEGAL.includes(path) || legal.includes(path))
}

/** The legal pages listed in [publicDir]/legal/pages.json, as paths (for the sitemap). */
export async function publishedLegalPaths (publicDir) {
  try {
    const pages = JSON.parse(await readFile(join(publicDir, 'legal/pages.json'), 'utf8'))
    return Array.isArray(pages) ? LEGAL.filter(path => pages.includes(path.slice(1))) : []
  } catch {
    return []
  }
}

/**
 * Builds src/prerender.js for Node with [ssrConfig] (the app's plugins, aliases and defines),
 * then writes each public page of [outDir] and app.html, the page of every other route.
 * Returns the paths rendered.
 */
export async function prerender ({ root, outDir, siteUrl, ssrConfig }) {
  const ssrDir = join(root, 'node_modules/.cache/ass-prerender')
  await build({
    ...ssrConfig,
    root,
    configFile: false,
    logLevel: 'warn',
    build: { ssr: 'src/prerender.js', outDir: ssrDir, emptyOutDir: true, copyPublicDir: false }
  })
  const entry = await import(pathToFileURL(join(ssrDir, 'prerender.js')).href)
  const template = await readFile(join(outDir, 'index.html'), 'utf8')
  // Source module → its built files: a page loaded on demand (the legal pages) links its own CSS,
  // so it is styled before the app runs, and its JavaScript, so the app takes over sooner
  const manifestFile = join(outDir, '.vite/ssr-manifest.json')
  const manifest = JSON.parse(await readFile(manifestFile, 'utf8'))
  const assetsOf = modules => [...new Set(modules.flatMap(id => manifest[id] || []))]
    .map(file => file.replace(/^\//, ''))
    .filter(file => /\.(css|js)$/.test(file))

  const realFetch = globalThis.fetch
  globalThis.fetch = buildFetch(outDir, realFetch)
  try {
    const paths = await pagesToRender(entry)
    // No robots tag: the router sets it per route once the app runs, and the legal pages
    // mounted at run time (not rendered here) must stay indexable
    await writeFile(join(outDir, 'app.html'), pageHtml(template, {
      path: null,
      head: { title: 'Anonymous Simple Stats', description: null, noindex: false, canonical: null }
    }, siteUrl))
    for (const path of paths) {
      const { html, head, modules } = await entry.render(path)
      await writeFile(join(outDir, fileOf(path)), pageHtml(template, { path, head, body: html, assets: assetsOf(modules) }, siteUrl))
    }
    return paths
  } finally {
    globalThis.fetch = realFetch
    await rm(ssrDir, { recursive: true, force: true })
    await rm(join(outDir, '.vite'), { recursive: true, force: true })
  }
}
