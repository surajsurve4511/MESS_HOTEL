import { useState, useEffect } from 'react'

/**
 * Monitors browser network connectivity and presents visible offline/online feedback.
 * Prevents silent failures when staff/owners lose connectivity at 360px or desktop.
 */
export function NetworkStatusBanner() {
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [showReconnected, setShowReconnected] = useState(false)

  useEffect(() => {
    if (typeof window === 'undefined') return

    const handleOffline = () => {
      setIsOnline(false)
      setShowReconnected(false)
    }

    const handleOnline = () => {
      setIsOnline(true)
      setShowReconnected(true)
      const timer = setTimeout(() => {
        setShowReconnected(false)
      }, 4000)
      return () => clearTimeout(timer)
    }

    window.addEventListener('offline', handleOffline)
    window.addEventListener('online', handleOnline)

    return () => {
      window.removeEventListener('offline', handleOffline)
      window.removeEventListener('online', handleOnline)
    }
  }, [])

  if (!isOnline) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          background: '#B91C1C',
          color: '#FFFFFF',
          padding: '8px 16px',
          textAlign: 'center',
          fontSize: '0.875rem',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          zIndex: 1000,
        }}
      >
        <span aria-hidden="true">📡</span>
        <span>You are currently offline. Operations requiring server synchronization are paused.</span>
      </div>
    )
  }

  if (showReconnected) {
    return (
      <div
        role="status"
        aria-live="polite"
        style={{
          background: '#15803D',
          color: '#FFFFFF',
          padding: '8px 16px',
          textAlign: 'center',
          fontSize: '0.875rem',
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '8px',
          zIndex: 1000,
        }}
      >
        <span aria-hidden="true">✅</span>
        <span>Internet connection restored. Synchronizing workspace...</span>
      </div>
    )
  }

  return null
}

export default NetworkStatusBanner
