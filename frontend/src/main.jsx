import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import { applyStorefront, loadStorefront } from './data/runtime'

// The store's live content (from the admin dashboard) loads first, then the app starts.
// App is imported afterwards on purpose: catalogue modules read the loaded data when they load.
async function start() {
  applyStorefront(await loadStorefront())
  const { default: App } = await import('./App.jsx')
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
}

start()
