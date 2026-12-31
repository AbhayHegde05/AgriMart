// Main Entry Point
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, MemoryRouter } from 'react-router-dom'
import { I18nextProvider, useTranslation } from 'react-i18next'
import i18n from './i18n'
import App from './App'
import './index.css'
import { AuthProvider } from './hooks/useAuth'
import { PortalThemeProvider } from './components/theme/PortalThemeProvider'
import { ToastProvider } from './components/ui/Toast'
import { Sentry, initSentry } from './lib/sentry'
import { registerServiceWorker } from './lib/pushNotifications'

// A self-contained file preview has no server to resolve app routes.
const Router = import.meta.env.MODE === 'local-review' ? MemoryRouter : BrowserRouter

// Error tracking is inert unless VITE_SENTRY_DSN is configured.
initSentry()

if (typeof window !== 'undefined') {
  window.addEventListener('load', () => { registerServiceWorker() })
}

function SentryFallback() {
  const { t } = useTranslation('common')
  return (
    <main className="min-h-screen bg-canvas flex items-center justify-center p-4">
      <div className="plane-1 max-w-sm space-y-5 p-7 text-center">
        <h1 className="text-xl font-display text-loam">{t('errors.somethingWrong')}</h1>
        <button onClick={() => window.location.reload()} className="btn-canopy w-full py-3">
          {t('errors.reloadPage')}
        </button>
      </div>
    </main>
  )
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Router>
      <I18nextProvider i18n={i18n}>
        <ToastProvider>
          <AuthProvider>
            <PortalThemeProvider>
              <Sentry.ErrorBoundary fallbackRender={() => <SentryFallback />}>
                <App />
              </Sentry.ErrorBoundary>
            </PortalThemeProvider>
          </AuthProvider>
        </ToastProvider>
      </I18nextProvider>
    </Router>
  </React.StrictMode>,
)
