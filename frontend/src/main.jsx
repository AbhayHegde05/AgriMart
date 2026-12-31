// Main Entry Point
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, MemoryRouter } from 'react-router-dom'
import { I18nextProvider } from 'react-i18next'
import i18n from './i18n'
import App from './App'
import './index.css'
import { AuthProvider } from './hooks/useAuth'
import { ToastProvider } from './components/ui/Toast'

// A self-contained file preview has no server to resolve app routes.
const Router = import.meta.env.MODE === 'local-review' ? MemoryRouter : BrowserRouter

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Router>
      <I18nextProvider i18n={i18n}>
        <ToastProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
        </ToastProvider>
      </I18nextProvider>
    </Router>
  </React.StrictMode>,
)
