import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { applyStorefront, loadStorefront, withBundled } from './data/runtime'

// The brand font, preloaded in index.html; applied here so it never blocks the first paint
// (the Content-Security-Policy allows no inline onload handler for that).
const font = document.createElement('link')
font.rel = 'stylesheet'
font.href = 'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Plus+Jakarta+Sans:wght@400..800&display=swap'
document.head.append(font)

// The store's live content (from the admin dashboard) loads first, then the app starts.
// App is imported afterwards on purpose: catalogue modules read the loaded data when they load.
async function start() {
  applyStorefront(await withBundled(await loadStorefront()))
  const { default: App } = await import('./App.jsx')
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

start()
