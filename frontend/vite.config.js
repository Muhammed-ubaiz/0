import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// The store's public address in index.html (%SITE_URL%): VITE_SITE_URL as Vite resolved it
// (host environment, then .env files), else the current address until the custom domain is live.
function siteUrl() {
  let site = 'https://idealpack-store.web.app'
  return {
    name: 'site-url',
    configResolved(config) {
      if (config.env.VITE_SITE_URL) site = config.env.VITE_SITE_URL.replace(/\/$/, '')
    },
    transformIndexHtml: (html) => html.replaceAll('%SITE_URL%', site),
  }
}

// Fields the website never reads, or that repeat another field (id = handle,
// image = images[0], description = the generic sentence of the first import, never shown). Leaving
// them out halves the catalogue in the JavaScript bundle; data/products.js
// rebuilds the repeated ones. src/data/products.json stays the full source.
const UNUSED = ['id', 'image', 'currency', 'rating', 'reviews_count', 'badge']
const describe = (title) => `${title}. Premium food-grade packaging solution by Ideal Pack, designed for restaurants, catering, cafes, and household food storage across UAE.`

function slimCatalogue() {
  return {
    name: 'slim-catalogue',
    enforce: 'pre',
    load(id) {
      if (!id.replace(/\\/g, '/').endsWith('/src/data/products.json')) return null
      const products = JSON.parse(readFileSync(id, 'utf8')).map((product) => {
        const slim = { ...product }
        for (const key of UNUSED) delete slim[key]
        if (slim.compare_at_price == null) delete slim.compare_at_price
        if (slim.description === describe(product.title)) delete slim.description
        return slim
      })
      return JSON.stringify(products)
    },
  }
}

// main.jsx reads the live catalogue before it imports App.jsx, so on a first visit the app's code
// would start downloading only after the server answered. This hint downloads the app (with its
// imports) in parallel from the start; it still runs in the same order.
function preloadStartup() {
  const wanted = (chunk) => {
    const id = (chunk.facadeModuleId ?? '').replace(/\\/g, '/')
    return id.endsWith('/src/App.jsx')
  }
  return {
    name: 'preload-startup',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) return html
        const files = new Set()
        const add = (name) => {
          const chunk = bundle[name]
          if (!chunk || chunk.type !== 'chunk' || files.has(name)) return
          files.add(name)
          chunk.imports.forEach(add)
        }
        Object.values(bundle).filter((chunk) => chunk.type === 'chunk' && !chunk.isEntry && wanted(chunk)).forEach((chunk) => add(chunk.fileName))
        const tags = [...files].filter((name) => !html.includes(name)).map((name) => `<link rel="modulepreload" crossorigin href="/${name}">`)
        return html.replace('</head>', `${tags.join('')}</head>`)
      },
    },
  }
}

// The homepage gets index.html (with its hero image preloads); every other URL is rewritten to
// app.html, the same page without them (the web host's rewrite rules), so other pages don't download the hero.
function appHtml() {
  return {
    name: 'app-html',
    apply: 'build',
    enforce: 'post',
    generateBundle(options, bundle) {
      const index = bundle['index.html']
      if (!index) return
      const html = String(index.source)
      const stripped = html.replace(/\s*<!-- home-only:start[\s\S]*?<!-- home-only:end -->/, '')
      if (stripped === html) this.error('index.html has no home-only block')
      this.emitFile({ type: 'asset', fileName: 'app.html', source: stripped })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [slimCatalogue(), react(), tailwindcss(), preloadStartup(), appHtml(), siteUrl()],
  // Local development address: http://localhost:3000
  server: { port: 3000, strictPort: true },
})
