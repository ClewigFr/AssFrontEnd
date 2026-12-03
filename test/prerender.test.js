import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fileOf, pageHtml, publishedLegalPaths } from '../build/prerender.js'
import { api } from '@/api'
import { legalPages, render } from '@/prerender'
import { resetLegalPages } from '@/legal'

vi.mock('@/api', () => ({ BACKEND_URL: 'https://api.example.com', api: { get: vi.fn() } }))

// The shape of the built index.html (seo() in vite.config.js adds og:url, the image and hreflang)
const TEMPLATE = `<!DOCTYPE html>
<html lang="fr">
  <head>
    <title>Analytics anonymes | Anonymous Simple Stats</title>
    <meta name="description" content="Description de l'accueil.">
    <meta property="og:title" content="Analytics anonymes">
    <meta property="og:description" content="Aperçu de l'accueil.">
    <script type="module" crossorigin src="/assets/main-1.js"></script>
    <link rel="stylesheet" crossorigin href="/assets/main-1.css">
    <meta property="og:url" content="https://ass.example.com/">
    <link rel="alternate" hreflang="fr" href="https://ass.example.com/">
    <link rel="alternate" hreflang="en" href="https://ass.example.com/en/">
  </head>
  <body>
    <div id="app"></div>
  </body>
</html>`

const SITE = 'https://ass.example.com'

describe('pageHtml', () => {
  it('gives the home page its body and canonical link, and keeps its alternates', () => {
    const head = { title: 'Analytics anonymes | Anonymous Simple Stats', description: 'Description de l\'accueil.', noindex: false, canonical: '/' }
    const html = pageHtml(TEMPLATE, { path: '/', head, body: '<h1>Accueil</h1>' }, SITE)
    expect(html).toContain('<div id="app"><h1>Accueil</h1></div>')
    expect(html).toContain('<link rel="canonical" href="https://ass.example.com/">')
    expect(html).toContain('hreflang="en"')
    expect(html).toContain('<meta property="og:description" content="Aperçu de l\'accueil.">')
    expect(html).not.toContain('robots')
  })

  it('gives another page its own head, without the alternates of the home page', () => {
    const head = { title: 'Confidentialité | Anonymous Simple Stats', description: 'Ce qui est "collecté" & gardé.', noindex: false, canonical: '/privacy' }
    const html = pageHtml(TEMPLATE, { path: '/privacy', head, body: '<h1>Confidentialité</h1>', assets: ['assets/main-1.css', 'assets/Legal-2.js', 'assets/Legal-2.css'] }, SITE)
    expect(html).toContain('<title>Confidentialité | Anonymous Simple Stats</title>')
    expect(html).toContain('<meta name="description" content="Ce qui est &quot;collecté&quot; &amp; gardé.">')
    expect(html).toContain('<meta property="og:title" content="Confidentialité | Anonymous Simple Stats">')
    expect(html).toContain('<meta property="og:url" content="https://ass.example.com/privacy">')
    expect(html).toContain('<link rel="canonical" href="https://ass.example.com/privacy">')
    expect(html).not.toContain('hreflang')
    // Its own chunks, once
    expect(html).toContain('<link rel="modulepreload" crossorigin href="/assets/Legal-2.js">')
    expect(html).toContain('<link rel="stylesheet" crossorigin href="/assets/Legal-2.css">')
    expect(html.match(/main-1\.css/g)).toHaveLength(1)
  })

  it('keeps a noindex page out of the index, without a canonical address', () => {
    const head = { title: 'Se connecter | Anonymous Simple Stats', description: null, noindex: true, canonical: null }
    const html = pageHtml(TEMPLATE, { path: '/login', head, body: '<form></form>' }, SITE)
    expect(html).toContain('<meta name="robots" content="noindex">')
    expect(html).not.toContain('canonical')
    expect(html).not.toContain('og:url')
    expect(html).not.toContain('name="description"')
    expect(html).not.toContain('og:description')
  })

  it('writes no absolute address without SITE_URL', () => {
    const head = { title: 'Accueil', description: 'Accueil.', noindex: false, canonical: '/' }
    const html = pageHtml(TEMPLATE.replace(/\n *<meta property="og:url"[^>]*>/, ''), { path: '/', head }, '')
    expect(html).not.toContain('canonical')
    expect(html).not.toContain('og:url')
  })
})

describe('fileOf', () => {
  it('serves / from index.html and /privacy from privacy.html', () => {
    expect(fileOf('/')).toBe('index.html')
    expect(fileOf('/privacy')).toBe('privacy.html')
  })
})

describe('publishedLegalPaths', () => {
  it('lists the legal pages of public/legal/pages.json, none without it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ass-legal-'))
    expect(await publishedLegalPaths(dir)).toEqual([])
    await mkdir(join(dir, 'legal'))
    await writeFile(join(dir, 'legal/pages.json'), '["terms", "legal", "other"]')
    expect(await publishedLegalPaths(dir)).toEqual(['/legal', '/terms'])
  })
})

// The pages rendered without a browser: a component that reads window or document before
// being mounted would break the build
describe('render', () => {
  const files = {
    '/legal/pages.json': '["privacy"]',
    '/legal/privacy.html': '<h1>Politique de confidentialité</h1><p>Conservé {{retention}}.</p>'
  }
  const fetchFiles = async url => url in files ? new Response(files[url]) : new Response(null, { status: 404 })

  beforeEach(() => {
    resetLegalPages()
    vi.stubGlobal('fetch', fetchFiles)
    api.get.mockImplementation(path => path === 'limits'
      ? Promise.resolve({ maxApps: 3, maxPagesPerApp: 20, maxMonthlyViews: 1000, retentionDays: 30 })
      : Promise.reject(new Error('offline')))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('renders the home page with the settings of the instance', async () => {
    await legalPages(fetchFiles)
    const { html, head } = await render('/')
    expect(html).toContain('anonymes par conception')
    expect(html).toContain('assLib:0.6.1')
    expect(html).toContain('pages par application')
    expect(html).toContain('href="/privacy"')
    expect(head).toMatchObject({ canonical: '/', noindex: false })
  })

  it('renders a legal page with its text', async () => {
    await legalPages(fetchFiles)
    const { html, head, modules } = await render('/privacy')
    expect(html).toContain('Politique de confidentialité')
    expect(html).toContain('Conservé 30 jours.')
    expect(head).toMatchObject({ title: 'Politique de confidentialité | Anonymous Simple Stats', canonical: '/privacy' })
    expect(modules.some(id => id.endsWith('LegalPage.vue'))).toBe(true)
  })

  it('renders the forms as noindex pages', async () => {
    await legalPages(fetchFiles)
    for (const path of ['/login', '/register', '/forgot']) {
      const { head } = await render(path)
      expect(head).toMatchObject({ noindex: true, canonical: null })
    }
  })
})
