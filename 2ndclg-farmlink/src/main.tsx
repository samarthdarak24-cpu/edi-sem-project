import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary.tsx'
import { initOutbox } from './system/outbox.ts'
import { setLang, getLang } from './i18n/index.ts'

// Persisted language is applied before first paint so the document lang
// attribute and speech locale already match the user's choice.
setLang(getLang());
initOutbox();

// The service worker is production-only: Vite's dev server serves modules from
// memory and an intervening SW would cache stale HMR assets.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // PWA features are progressive enhancement — never block the app.
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
