import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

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

// https://vite.dev/config/
export default defineConfig({
  plugins: [slimCatalogue(), react(), tailwindcss()],
  // Local development address: http://localhost:3000
  server: { port: 3000, strictPort: true },
})
