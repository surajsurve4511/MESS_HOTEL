/** Error boundary unit test in memory. */
import { describe, it, expect, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { ErrorBoundary } from './ErrorBoundary'

function ProblemChild({ shouldThrow = false }: { shouldThrow?: boolean }) {
  if (shouldThrow) {
    throw new Error('Exploded with bearer secret_token_12345')
  }
  return createElement('div', null, 'CHILD_CONTENT')
}

describe('ErrorBoundary', () => {
  it('renders children when no error occurs', () => {
    const html = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(ErrorBoundary, null, createElement(ProblemChild, { shouldThrow: false }))
      )
    )
    expect(html).toContain('CHILD_CONTENT')
    expect(html).not.toContain('Something went wrong')
  })

  it('renders recoverable error UI when a child throws during render', () => {
    // In React 19 / static markup, if a child throws inside renderToStaticMarkup, it bubbles up
    // unless caught. But ErrorBoundary's getDerivedStateFromError is called during React's lifecycle.
    // In SSR / renderToStaticMarkup, ErrorBoundary getDerivedStateFromError may not trigger automatically
    // without client mount, so we can test ErrorBoundary's getDerivedStateFromError and render directly.
    const state = ErrorBoundary.getDerivedStateFromError(new Error('Simulated failure with bearer secret_token_abc'))
    expect(state.hasError).toBe(true)
    expect(state.error?.message).toContain('Simulated failure')

    // Test instance rendering with error state
    const boundary = new ErrorBoundary({ children: 'CHILD' })
    boundary.state = { hasError: true, error: new Error('Simulated failure with bearer secret_token_abc') }
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, boundary.render()))

    expect(html).toContain('Something went wrong')
    expect(html).toContain('Simulated failure with bearer [REDACTED]')
    expect(html).not.toContain('secret_token_abc')
    expect(html).toContain('Try again')
    expect(html).toContain('Return to products')
  })

  it('supports custom fallback render prop', () => {
    const boundary = new ErrorBoundary({
      children: 'CHILD',
      fallback: ({ error, reset }) => createElement('button', { onClick: reset }, `Custom: ${error.message}`),
    })
    boundary.state = { hasError: true, error: new Error('Custom error') }
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, boundary.render()))
    expect(html).toContain('Custom: Custom error')
  })

  it('resets error state when handleReset is called', () => {
    const onReset = vi.fn()
    const boundary = new ErrorBoundary({ children: 'CHILD', onReset })
    boundary.state = { hasError: true, error: new Error('Boom') }
    vi.spyOn(boundary, 'setState').mockImplementation(newState => {
      if (newState && typeof newState === 'object') Object.assign(boundary.state, newState)
    })

    boundary.handleReset()
    expect(onReset).toHaveBeenCalled()
    expect(boundary.setState).toHaveBeenCalledWith({ hasError: false, error: null })
  })
})
