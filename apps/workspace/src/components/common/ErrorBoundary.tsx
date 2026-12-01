import React, { Component, type ErrorInfo, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

export interface ErrorBoundaryProps {
  children: ReactNode
  fallback?: ReactNode | ((props: { error: Error; reset: () => void }) => ReactNode)
  title?: string
  description?: string
  onReset?: () => void
}

interface ErrorBoundaryState {
  hasError: boolean
  error: Error | null
}

/**
 * Catches rendering errors anywhere in child components to prevent white screens.
 * Provides accessible, recoverable failure UI matching the project design system.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    // Log safely without sensitive tokens or credentials
    const sanitizedMessage = error.message ? error.message.replace(/bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'bearer [REDACTED]') : 'Unknown render error'
    if (typeof console !== 'undefined' && console.error) {
      console.error('[ErrorBoundary caught error]', sanitizedMessage, errorInfo.componentStack)
    }
  }

  handleReset = (): void => {
    this.props.onReset?.()
    this.setState({ hasError: false, error: null })
  }

  render(): ReactNode {
    if (this.state.hasError) {
      if (typeof this.props.fallback === 'function') {
        return this.props.fallback({ error: this.state.error || new Error('Render error'), reset: this.handleReset })
      }
      if (this.props.fallback) {
        return this.props.fallback
      }

      const errorMessage = this.state.error?.message
        ? this.state.error.message.replace(/bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'bearer [REDACTED]')
        : 'An unexpected application error occurred.'

      return (
        <section className="page-container hos-error-boundary" role="alert" aria-live="assertive" style={{ maxWidth: '640px', margin: '40px auto', padding: '32px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
            <span style={{ fontSize: '2rem' }} aria-hidden="true">⚠️</span>
            <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800, color: 'var(--color-navy, #1B2B4B)' }}>
              {this.props.title || 'Something went wrong in this workspace view'}
            </h1>
          </div>
          <p style={{ color: 'var(--color-text-secondary, #666)', fontSize: '0.95rem', lineHeight: 1.5 }}>
            {this.props.description || 'A recoverable error occurred while displaying this screen. Your data and session remain intact.'}
          </p>
          <div style={{ background: 'var(--color-bg-elevated, #F9F9F8)', border: '1px solid var(--color-border, #E2E0D8)', borderRadius: '8px', padding: '12px 16px', margin: '16px 0', fontSize: '0.85rem', color: 'var(--color-text, #1A1A1A)', wordBreak: 'break-word', fontFamily: 'monospace' }}>
            {errorMessage}
          </div>
          <div className="hos-controls" style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', marginTop: '20px' }}>
            <button
              type="button"
              className="hos-button"
              onClick={this.handleReset}
              style={{ minHeight: '44px', minWidth: '120px' }}
            >
              Try again
            </button>
            <Link
              className="hos-button hos-secondary"
              to="/platform"
              style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center' }}
            >
              Return to products
            </Link>
            <Link
              className="hos-button hos-secondary"
              to="/login"
              style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center' }}
            >
              Sign in again
            </Link>
          </div>
        </section>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary
