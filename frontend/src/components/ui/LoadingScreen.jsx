// Editorial Loading Screen Component
import { Loader2, Wifi, WifiOff, Sprout } from 'lucide-react'
import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'

export function LoadingScreen({ message, showConnectionStatus = false }) {
  const { t } = useTranslation('common')
  const [isOnline, setIsOnline] = useState(navigator.onLine)
  const displayMessage = message || t('loadingScreen.defaultMessage')

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  return (
    <div className="fixed inset-0 bg-canvas flex items-center justify-center z-50">
      <div className="text-center space-y-5 max-w-sm px-6">
        <div className="w-16 h-16 mx-auto bg-canopy rounded-2xl flex items-center justify-center shadow-plane-2">
          <Sprout className="w-8 h-8 text-accent-ink" strokeWidth={1.75} />
        </div>

        <div>
          <h1 className="text-3xl font-display font-semibold text-loam">AgriMart</h1>
          <p className="text-sm text-muted mt-1">{t('loadingScreen.title')}</p>
        </div>

        <div className="flex items-center justify-center gap-2.5 text-sm font-medium text-loam">
          <Loader2 className="w-4 h-4 text-canopy animate-spin" strokeWidth={1.75} />
          <span>{displayMessage}</span>
        </div>

        {showConnectionStatus && (
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold border ${
              isOnline
                ? 'bg-canopy-tint text-canopy border-canopy/20'
                : 'bg-status-dispute-tint text-status-dispute border-status-dispute/25'
            }`}
          >
            {isOnline ? (
              <>
                <Wifi className="w-3.5 h-3.5" strokeWidth={1.75} />
                {t('loadingScreen.connected')}
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                {t('loadingScreen.offline')}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export function LoadingSkeleton({ className = '' }) {
  return <div className={`animate-pulse bg-oat rounded-xl ${className}`} />
}

export default LoadingScreen
