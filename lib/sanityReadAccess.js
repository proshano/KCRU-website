// How the server's read-only Sanity clients authenticate. This module has no imports,
// so scripts and tests can use it without loading the clients.
//
// Sanity answers a request that carries no token only from a public dataset, and
// then only with documents whose id has no dot. A private dataset answers such a
// request with HTTP 200 and no documents, not an error, so a reader without a token
// sees an empty site instead of a failure. Set SANITY_API_READ_TOKEN to a token with
// the Viewer role wherever server code runs (Vercel, the GitHub Actions workflows,
// .env.local) and the read clients in lib/sanity.js send it.
//
// The variable is server-only. Never give it a NEXT_PUBLIC_ or SANITY_STUDIO_ name:
// both prefixes are copied into browser bundles.

export const SANITY_READ_TOKEN_ENV = 'SANITY_API_READ_TOKEN'

export function resolveSanityReadToken(env = process.env) {
  const value = env?.[SANITY_READ_TOKEN_ENV]
  return typeof value === 'string' ? value.trim() : ''
}

// Options to spread into a read client. With no token this adds nothing, and the
// client behaves as it always has. With a token it also asks for the published
// perspective: at API version 2024-01-01 a request with a token defaults to `raw`,
// which returns Studio drafts and release versions next to the published documents,
// and those must never reach a public page.
export function sanityReadClientOptions(env = process.env) {
  const token = resolveSanityReadToken(env)
  if (!token) return {}
  return { token, perspective: 'published' }
}

export class SanityReadAccessError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SanityReadAccessError'
  }
}

// Site Settings exists in every working dataset, so a read that returns none means
// the reader cannot see the dataset. Call this before anything that would treat an
// empty answer as real: a page render (the regeneration fails and the last good page
// stays up) or a refresh that writes what it read back to Sanity.
export function assertSiteSettingsLoaded(settings, env = process.env) {
  if (settings && typeof settings === 'object') return settings
  const advice = resolveSanityReadToken(env)
    ? `${SANITY_READ_TOKEN_ENV} is set, so check that it is a Viewer token for this project and dataset.`
    : `If the dataset is private, set ${SANITY_READ_TOKEN_ENV} to a Viewer token in this environment.`
  throw new SanityReadAccessError(`Sanity returned no Site Settings document. ${advice}`)
}
