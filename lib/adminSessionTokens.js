import crypto from 'node:crypto'

// Bearer sessions for the link in a study approval email. That link is the only
// thing that still creates one; staff otherwise sign in with Microsoft (lib/auth.js).
//
// Three rules keep a stored session record from being worth anything by itself:
// - The token exists only in the email. Sanity stores its SHA-256 (`tokenHash`),
//   and a lookup hashes whatever was presented, so the stored value is not a token.
//   The token is 32 random bytes, so a plain hash is enough; there is nothing to guess.
// - The document id contains a dot. Sanity returns such documents only to a request
//   that carries a token.
// - A session without a readable, future `expiresAt` is not a session.
//
// This module takes the Sanity client as an argument and imports nothing from the
// app, so the tests can run it against an in-memory client.

export const ADMIN_SESSION_TYPE = 'adminSession'
export const ADMIN_SESSION_ID_PREFIX = 'adminSession.'

// `writeClient` reads with the raw perspective, which also returns Studio drafts
// and release versions; a session is only ever the published record.
export const ADMIN_SESSION_LOOKUP_QUERY = `*[
  _type == "${ADMIN_SESSION_TYPE}" &&
  tokenHash == $tokenHash &&
  !(_id in path("drafts.**")) &&
  !(_id in path("versions.**"))
][0]{ _id, email, expiresAt, revoked }`

export function hashSessionToken(token) {
  return crypto.createHash('sha256').update(String(token), 'utf8').digest('hex')
}

export function isSessionCurrent(session, now = Date.now()) {
  if (!session || session.revoked) return false
  const expiresAt = Date.parse(session.expiresAt)
  return Number.isFinite(expiresAt) && expiresAt > now
}

export async function createAdminTokenSession({
  client,
  email,
  sessionTtlHours,
  now = Date.now(),
  createToken = () => crypto.randomBytes(32).toString('hex'),
  createId = () => crypto.randomUUID(),
}) {
  if (!email) {
    throw new Error('Email is required.')
  }
  const lifetimeMs = Number(sessionTtlHours) * 60 * 60 * 1000
  if (!Number.isFinite(lifetimeMs) || lifetimeMs <= 0) {
    throw new Error('Session lifetime must be a positive number of hours.')
  }

  const token = createToken()
  const expiresAt = new Date(now + lifetimeMs).toISOString()

  await client.create({
    _id: `${ADMIN_SESSION_ID_PREFIX}${createId()}`,
    _type: ADMIN_SESSION_TYPE,
    email,
    tokenHash: hashSessionToken(token),
    createdAt: new Date(now).toISOString(),
    expiresAt,
    revoked: false,
  })

  return { token, expiresAt }
}

export async function findAdminSession({ client, token, now = Date.now() }) {
  const presented = typeof token === 'string' ? token.trim() : ''
  if (!presented) return null
  const session = await client.fetch(ADMIN_SESSION_LOOKUP_QUERY, {
    tokenHash: hashSessionToken(presented),
  })
  return isSessionCurrent(session, now) ? session : null
}
