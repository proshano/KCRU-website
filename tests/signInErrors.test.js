import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { describeSignInError } from '../lib/signInErrors.js'

test('a refused person is told about the allowlist', () => {
  assert.equal(
    describeSignInError('AccessDenied'),
    'Your account is not on the allowlist. Contact the site administrator if you need access.'
  )
})

test('any other sign-in error gets a message that never repeats the code', () => {
  const codes = [
    'Configuration',
    'OAuthSignin',
    'OAuthCallback',
    'Callback',
    'undefined',
    'constructor',
    // What NextAuth passes on when the allowlist cannot be read.
    'Service Unavailable - The request could not be completed',
  ]
  for (const code of codes) {
    const message = describeSignInError(code)
    assert.match(message, /^Sign-in .+ [Cc]ontact the site administrator/, code)
    assert.ok(!message.includes(code), code)
  }
})

test('the login page shows no message without an error', () => {
  for (const error of [undefined, null, '']) assert.equal(describeSignInError(error), null)
})

test('NextAuth sends sign-in errors to the login page', () => {
  // lib/auth.js needs the Next.js bundler to load, so read its settings from the source.
  const source = readFileSync(new URL('../lib/auth.js', import.meta.url), 'utf8')
  assert.match(source, /pages: \{[^}]*error: '\/login'/)
})
