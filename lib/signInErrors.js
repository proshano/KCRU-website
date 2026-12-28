// What the login page says for the `error` code NextAuth adds to its address. When a sign-in
// callback fails, NextAuth puts the exception's own text there, so anything not listed here gets
// the general message and is never shown.
const MESSAGES = new Map([
  ['AccessDenied', 'Your account is not on the allowlist. Contact the site administrator if you need access.'],
  ['Configuration', 'Sign-in is not set up correctly on this site. Contact the site administrator.'],
])
const GENERAL_MESSAGE = 'Sign-in did not work. Try again, and contact the site administrator if the problem continues.'

export function describeSignInError(error) {
  if (!error) return null
  return MESSAGES.get(error) || GENERAL_MESSAGE
}
