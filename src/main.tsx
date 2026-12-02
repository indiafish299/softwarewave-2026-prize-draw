import { createRoot } from 'react-dom/client'
import App from './App'
import '@astryxdesign/core/reset.css'
import '@astryxdesign/core/astryx.css'
import './styles.css'

createRoot(document.getElementById('root')!).render(<App />)

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  const register = () => navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {})
  if (document.readyState === 'complete') void register()
  else window.addEventListener('load', register, { once: true })
}
