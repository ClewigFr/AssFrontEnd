import { fileURLToPath, URL } from 'node:url'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { gzipSync, constants } from 'node:zlib'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { prerender, publishedLegalPaths } from './build/prerender.js'

// Backend base URL, read at build/dev time: BACKEND_URL=https://api.example.com npm run build
// Required for a production build, so a dashboard never calls someone else's API by mistake.
const isBuild = process.argv.includes('build')
const backendUrl = process.env.BACKEND_URL || (isBuild ? null : 'http://localhost:8099')
if (!backendUrl) throw new Error('Set BACKEND_URL for a production build, e.g. BACKEND_URL=https://api.example.com npm run build')

// Public address of this dashboard, for search engines and link previews (optional):
// SITE_URL=https://ass.example.com. Without it, no absolute URLs, no sitemap.
const siteUrl = (process.env.SITE_URL || '').replace(/\/+$/, '')

// Pages worth indexing, with the legal pages this build publishes (public/legal/pages.json).
// The forms (login, sign-up) are noindex: worth nothing in search results.
const SITEMAP_PATHS = ['/', '/en/']

// og:url, og:image, twitter:image (they must be absolute) and sitemap.xml, from SITE_URL
function seo() {
  return {
    name: 'seo',
    transformIndexHtml(html, ctx) {
      // The English page (en/index.html) is static HTML: it shows the real API address
      html = html.replaceAll('__ASS_ENDPOINT__', backendUrl)
      if (!siteUrl) return html
      const path = ctx.path.startsWith('/en/') ? '/en/' : '/'
      // The French pages get theirs from build/prerender.js and the router; the English page is a single page
      const canonical = path === '/en/' ? `\n    <link rel="canonical" href="${siteUrl}/en/">` : ''
      return html.replace('</head>', `    <meta property="og:url" content="${siteUrl}${path}">
    <meta property="og:image" content="${siteUrl}/og-image.png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:image" content="${siteUrl}/og-image.png">
    <link rel="alternate" hreflang="fr" href="${siteUrl}/">
    <link rel="alternate" hreflang="en" href="${siteUrl}/en/">
    <link rel="alternate" hreflang="x-default" href="${siteUrl}/en/">${canonical}
  </head>`)
    },
    async generateBundle() {
      if (!siteUrl) return
      const paths = [...SITEMAP_PATHS, ...await publishedLegalPaths(fileURLToPath(new URL('./public', import.meta.url)))]
      const urls = paths.map(path => `  <url><loc>${siteUrl}${path}</loc></url>`).join('\n')
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
      })
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\nDisallow: /apps\nDisallow: /account\n\nSitemap: ${siteUrl}/sitemap.xml\n`
      })
    }
  }
}

// What the pages need to render outside the browser too (build/prerender.js)
const shared = {
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
  },
  define: {
    __BACKEND_URL__: JSON.stringify(backendUrl),
    __SITE_URL__: JSON.stringify(siteUrl)
  }
}

// After the build, in this order: the public pages rendered into their own HTML file
// (build/prerender.js), then a .gz next to each text file, at the highest level, once.
// nginx serves it as is (gzip_static), instead of compressing on every request.
function postBuild() {
  let root, outDir
  return {
    name: 'post-build',
    apply: 'build',
    configResolved(config) {
      root = config.root
      outDir = resolve(config.root, config.build.outDir)
    },
    async closeBundle() {
      const pages = await prerender({ root, outDir, siteUrl, ssrConfig: { ...shared, plugins: [vue()] } })
      console.log(`Rendered ${pages.length} pages: ${pages.join(' ')}`)
      precompress(outDir)
    }
  }
}

function precompress(outDir) {
  const walk = dir => readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)])
  for (const file of walk(outDir)) {
    if (!/\.(html|css|js|json|svg|txt|xml)$/.test(file)) continue
    const raw = readFileSync(file)
    if (raw.length < 256) continue
    const gz = gzipSync(raw, { level: constants.Z_BEST_COMPRESSION })
    if (gz.length < raw.length) writeFileSync(file + '.gz', gz)
  }
}

export default defineConfig({
  ...shared,
  plugins: [vue(), seo(), postBuild()],
  build: {
    // Which CSS and JavaScript files each component ends up in, for the pages rendered at build
    // time (build/prerender.js, which deletes it afterwards)
    ssrManifest: true,
    // The French app, and the English landing page as plain static HTML (indexable without JS)
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        en: fileURLToPath(new URL('./en/index.html', import.meta.url))
      }
    }
  },
  server: {
    // 8080 is the origin the backend allows by default (CORS_ORIGINS)
    port: Number(process.env.PORT) || 8080
  },
  test: {
    environment: 'node',
    // Playwright's end-to-end tests run with npm run e2e
    include: ['test/**/*.test.js']
  }
})
