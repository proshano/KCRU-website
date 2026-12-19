import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  ADMIN_SESSION_ID_PREFIX,
  ADMIN_SESSION_LOOKUP_QUERY,
  createAdminTokenSession,
  findAdminSession,
  hashSessionToken,
  isSessionCurrent,
} from '../lib/adminSessionTokens.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const NOW = Date.parse('2026-12-18T12:00:00.000Z')
const HOUR = 60 * 60 * 1000

// Stands in for Sanity: stores what `create` receives and answers the lookup the
// way the query does (same type, matching tokenHash, published records only).
function memoryClient() {
  const documents = []
  const fetches = []
  return {
    documents,
    fetches,
    async create(doc) {
      documents.push(doc)
      return doc
    },
    async fetch(query, params) {
      fetches.push({ query, params })
      const match = documents.find(
        (doc) =>
          doc._type === 'adminSession' &&
          typeof doc.tokenHash === 'string' &&
          doc.tokenHash === params.tokenHash &&
          !doc._id.startsWith('drafts.') &&
          !doc._id.startsWith('versions.')
      )
      if (!match) return null
      const { _id, email, expiresAt, revoked } = match
      return { _id, email, expiresAt, revoked }
    },
  }
}

async function mint(client, overrides = {}) {
  return createAdminTokenSession({
    client,
    email: 'approver@example.org',
    sessionTtlHours: 72,
    now: NOW,
    ...overrides,
  })
}

function sourceFiles(dir) {
  const out = []
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const relative = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...sourceFiles(relative))
    else if (/\.(js|jsx|ts|tsx|mjs)$/.test(entry.name)) out.push(relative)
  }
  return out
}

function filesMatching(dirs, pattern) {
  return dirs
    .flatMap(sourceFiles)
    .filter((file) => pattern.test(fs.readFileSync(path.join(ROOT, file), 'utf8')))
}

test('a session token hashes to a fixed value that is not the token', () => {
  const token = 'a'.repeat(64)
  const hash = hashSessionToken(token)
  assert.match(hash, /^[0-9a-f]{64}$/)
  assert.notEqual(hash, token)
  assert.equal(hashSessionToken(token), hash)
  assert.notEqual(hashSessionToken('b'.repeat(64)), hash)
})

test('the stored session holds a hash under a dotted id and never the token', async () => {
  const client = memoryClient()
  const { token, expiresAt } = await mint(client)

  assert.match(token, /^[0-9a-f]{64}$/)
  assert.equal(expiresAt, new Date(NOW + 72 * HOUR).toISOString())
  assert.equal(client.documents.length, 1)

  const [doc] = client.documents
  assert.ok(doc._id.startsWith(ADMIN_SESSION_ID_PREFIX))
  assert.ok(doc._id.includes('.'))
  assert.equal(doc._type, 'adminSession')
  assert.equal(doc.email, 'approver@example.org')
  assert.equal(doc.tokenHash, hashSessionToken(token))
  assert.equal(doc.expiresAt, expiresAt)
  assert.equal(doc.revoked, false)
  assert.equal('token' in doc, false)
  assert.equal(JSON.stringify(doc).includes(token), false)
})

test('each session gets its own token and id', async () => {
  const client = memoryClient()
  const first = await mint(client)
  const second = await mint(client)
  assert.notEqual(first.token, second.token)
  assert.notEqual(client.documents[0]._id, client.documents[1]._id)
})

test('the emailed token finds its session', async () => {
  const client = memoryClient()
  const { token } = await mint(client)

  const session = await findAdminSession({ client, token, now: NOW + HOUR })
  assert.equal(session?.email, 'approver@example.org')
  assert.equal(session?._id, client.documents[0]._id)

  const padded = await findAdminSession({ client, token: `  ${token}\n`, now: NOW + HOUR })
  assert.equal(padded?._id, client.documents[0]._id)
})

test('the lookup sends the hash and nothing else', async () => {
  const client = memoryClient()
  const { token } = await mint(client)
  await findAdminSession({ client, token, now: NOW })

  assert.equal(client.fetches.length, 1)
  assert.deepEqual(client.fetches[0].params, { tokenHash: hashSessionToken(token) })
  assert.equal(client.fetches[0].query, ADMIN_SESSION_LOOKUP_QUERY)
})

test('what is stored in the session record does not work as a token', async () => {
  const client = memoryClient()
  await mint(client)
  const [doc] = client.documents

  for (const stored of [doc.tokenHash, doc._id, doc._id.slice(ADMIN_SESSION_ID_PREFIX.length), doc.email]) {
    assert.equal(await findAdminSession({ client, token: stored, now: NOW }), null)
  }
})

test('a record from before the change, holding a plain token, is not a session', async () => {
  const client = memoryClient()
  const legacyToken = 'c'.repeat(64)
  client.documents.push({
    _id: 'legacy-session',
    _type: 'adminSession',
    email: 'approver@example.org',
    token: legacyToken,
    expiresAt: new Date(NOW + 72 * HOUR).toISOString(),
    revoked: false,
  })

  assert.equal(await findAdminSession({ client, token: legacyToken, now: NOW }), null)
})

test('a blank or non-string token is refused without a query', async () => {
  const client = memoryClient()
  await mint(client)
  for (const token of ['', '   ', null, undefined, 42, {}, ['x']]) {
    assert.equal(await findAdminSession({ client, token, now: NOW }), null)
  }
  assert.equal(client.fetches.length, 0)
})

test('a wrong token finds nothing', async () => {
  const client = memoryClient()
  await mint(client)
  assert.equal(await findAdminSession({ client, token: 'd'.repeat(64), now: NOW }), null)
})

test('a session needs a readable expiry in the future and must not be revoked', async () => {
  const future = new Date(NOW + HOUR).toISOString()
  assert.equal(isSessionCurrent({ expiresAt: future, revoked: false }, NOW), true)
  assert.equal(isSessionCurrent({ expiresAt: future }, NOW), true)

  assert.equal(isSessionCurrent(null, NOW), false)
  assert.equal(isSessionCurrent({ expiresAt: future, revoked: true }, NOW), false)
  assert.equal(isSessionCurrent({ revoked: false }, NOW), false)
  assert.equal(isSessionCurrent({ expiresAt: null }, NOW), false)
  assert.equal(isSessionCurrent({ expiresAt: 'soon' }, NOW), false)
  assert.equal(isSessionCurrent({ expiresAt: new Date(NOW).toISOString() }, NOW), false)
  assert.equal(isSessionCurrent({ expiresAt: new Date(NOW - 1).toISOString() }, NOW), false)
})

test('an expired, revoked or undated stored session is refused', async () => {
  for (const change of [{ revoked: true }, { expiresAt: undefined }, { expiresAt: 'not a date' }]) {
    const client = memoryClient()
    const { token } = await mint(client)
    Object.assign(client.documents[0], change)
    assert.equal(await findAdminSession({ client, token, now: NOW + HOUR }), null)
  }

  const client = memoryClient()
  const { token } = await mint(client)
  assert.ok(await findAdminSession({ client, token, now: NOW + 72 * HOUR - 1 }))
  assert.equal(await findAdminSession({ client, token, now: NOW + 72 * HOUR }), null)
})

test('a session is not created without an email or a positive lifetime', async () => {
  const client = memoryClient()
  await assert.rejects(mint(client, { email: '' }), /Email is required/)
  for (const sessionTtlHours of [0, -1, undefined, 'three days', Number.NaN, Number.POSITIVE_INFINITY]) {
    await assert.rejects(mint(client, { sessionTtlHours }), /lifetime/)
  }
  assert.equal(client.documents.length, 0)
})

test('the lookup query matches the hash on published records only', () => {
  assert.match(ADMIN_SESSION_LOOKUP_QUERY, /_type == "adminSession"/)
  assert.match(ADMIN_SESSION_LOOKUP_QUERY, /tokenHash == \$tokenHash/)
  assert.match(ADMIN_SESSION_LOOKUP_QUERY, /!\(_id in path\("drafts\.\*\*"\)\)/)
  assert.match(ADMIN_SESSION_LOOKUP_QUERY, /!\(_id in path\("versions\.\*\*"\)\)/)
  assert.doesNotMatch(ADMIN_SESSION_LOOKUP_QUERY, /\btoken\s*==/)
})

test('sessions are read and written through the write client only', () => {
  const source = fs.readFileSync(path.join(ROOT, 'lib/adminSessions.js'), 'utf8')
  assert.match(source, /findAdminSession\(\{ client: writeClient,/)
  assert.match(source, /storeAdminTokenSession\(\{ client: writeClient,/)
  // Without a write token there is nothing that could have created a session.
  assert.match(source, /if \(!writeClient\.config\(\)\.token\) return null/)
})

test('no route or library matches a stored token, passcode or password', () => {
  const dirs = ['app', 'lib']
  // `token == $token` in a query means the stored value is itself the credential.
  assert.deepEqual(filesMatching(dirs, /\btoken\s*==\s*\$/), [])
  assert.deepEqual(filesMatching(dirs, /\bcodeHash\b|\bpasswordHash\b|pbkdf2/i), [])
  // These types only ever held plain tokens. Nothing creates them any more.
  assert.deepEqual(
    filesMatching(dirs, /studyCoordinatorSession|studyApprovalSession|studyUpdateAdminSession|adminCredential/),
    []
  )
})

test('only the session module creates session records', () => {
  const creators = filesMatching(['app', 'lib'], /_type:\s*(['"]adminSession['"]|ADMIN_SESSION_TYPE)/)
  assert.deepEqual(creators, ['lib/adminSessionTokens.js'])
})

test('the passcode and password sign-in routes stay removed', () => {
  const routeDirs = sourceFiles('app/api')
    .filter((file) => /(^|\/)route\.(js|ts)$/.test(file))
    .map((file) => path.dirname(file))
  const signInRoutes = routeDirs.filter((dir) =>
    ['login', 'verify', 'password', 'passcode'].includes(path.basename(dir))
  )
  assert.deepEqual(signInRoutes, [])
  assert.equal(fs.existsSync(path.join(ROOT, 'lib/adminPasscodeVerification.js')), false)
})

test('the Studio schema shows the hash field', () => {
  const schema = fs.readFileSync(path.join(ROOT, 'sanity/schemas/adminSession.js'), 'utf8')
  assert.match(schema, /name: 'tokenHash'/)
})
