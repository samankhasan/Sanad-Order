import '@fontsource-variable/noto-kufi-arabic'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import './index.css'
import { captureReferral } from './lib/referral'
import App from './App'
import { PrefsProvider } from './context/PrefsContext'
import { AuthProvider } from './context/AuthContext'
import { CartProvider } from './context/CartContext'
import { PricingProvider } from './context/PricingContext'
import { ToastProvider } from './context/ToastContext'
import { initNative } from './lib/native'
import ErrorBoundary from './components/ErrorBoundary'
import { installErrorReporting } from './lib/errors'

installErrorReporting()
initNative()

// Service worker only on the web (Capacitor serves files locally)
// Installed web apps (iPhone "Add to Home Screen") resume without reloading, so they would keep an old version:
// look for a new version every 5 minutes and whenever the app comes back to the screen (autoUpdate then reloads).
if (!('Capacitor' in window)) registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return
    const check = () => { if (navigator.onLine) reg.update().catch(() => {}) }
    setInterval(check, 5 * 60 * 1000)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
  }
})

captureReferral()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
    <PrefsProvider>
      <ToastProvider>
        <AuthProvider>
          <PricingProvider>
          <CartProvider>
            <App />
          </CartProvider>
          </PricingProvider>
        </AuthProvider>
      </ToastProvider>
    </PrefsProvider>
    </ErrorBoundary>
  </StrictMode>
)
