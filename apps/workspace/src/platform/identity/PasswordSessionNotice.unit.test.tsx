import { expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import PasswordSessionNotice from './PasswordSessionNotice'
import type { PasswordSessionStatus } from './lib/passwordSession'

const render = (status: PasswordSessionStatus) => renderToStaticMarkup(createElement(PasswordSessionNotice, { status, retry() {} }))
it('missing or expired sessions offer a direct fresh-link action', () => {
  const html = render('unavailable')
  expect(html).toContain('No valid session found')
  expect(html).toContain('href="/forgot-password"')
  expect(html).not.toContain('Retry verification')
})
it('verification outages offer retry without submitting the password form', () => {
  const html = render('error')
  expect(html).toContain('Unable to verify your session right now')
  expect(html).toContain('type="button"')
  expect(html).toContain('Retry verification')
  expect(html).toContain('href="/forgot-password"')
  expect(html).not.toContain('No valid session found')
})
it('pending verification never claims readiness', () => {
  const html = render('checking')
  expect(html).toContain('Verifying your password-reset session')
  expect(html).not.toContain('Your account session is verified')
})
it('verified sessions explain password requirements without failure actions', () => {
  const html = render('ready')
  expect(html).toContain('at least 12 characters')
  expect(html).not.toContain('/forgot-password')
  expect(html).not.toContain('Retry verification')
})
