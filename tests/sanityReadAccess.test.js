import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

import {
  SANITY_READ_TOKEN_ENV,
  SanityReadAccessError,
  assertSiteSettingsLoaded,
  resolveSanityReadToken,
  sanityReadClientOptions,
} from '../lib/sanityReadAccess.js'
import {
  PRIVATE_RECORD_TYPES,
  buildAnonymousCountQuery,
  summarizeDatasetAccess,
} from '../scripts/check-dataset-access.js'
import {
  SESSION_TYPES,
  parseRotationArgs,
  planManageTokenRotation,
  publishedIdOf,
} from '../scripts/rotate-access-tokens.js'

// fileURLToPath decodes the URL; .pathname keeps spaces as %20 and the scans fail.
const ROOT = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(join(ROOT, path), 'utf8')

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(js|jsx|ts|tsx)$/.test(name) ? [path] : []
  })
}

test('without the read token the read clients get no extra options', () => {
  assert.deepEqual(sanityReadClientOptions({}), {})
  assert.deepEqual(sanityReadClientOptions({ [SANITY_READ_TOKEN_ENV]: '' }), {})
  assert.deepEqual(sanityReadClientOptions({ [SANITY_READ_TOKEN_ENV]: '   ' }), {})
  // The write token is never borrowed for reads: Vercel already has it, so borrowing
  // would change how every page reads the moment this code is deployed.
  assert.deepEqual(sanityReadClientOptions({ SANITY_API_TOKEN: 'write-token' }), {})
})

test('with the read token the read clients send it and ask for published documents only', () => {
  assert.deepEqual(sanityReadClientOptions({ [SANITY_READ_TOKEN_ENV]: ' read-token\n' }), {
    token: 'read-token',
    perspective: 'published',
  })
  assert.equal(resolveSanityReadToken({ [SANITY_READ_TOKEN_ENV]: ' read-token ' }), 'read-token')
})

test('the read token variable is server-only', () => {
  assert.equal(SANITY_READ_TOKEN_ENV, 'SANITY_API_READ_TOKEN')
  assert.doesNotMatch(SANITY_READ_TOKEN_ENV, /^(NEXT_PUBLIC_|SANITY_STUDIO_)/)

  // Next copies NEXT_PUBLIC_ variables and the Studio copies SANITY_STUDIO_ variables
  // into browser bundles, and Studio code and client components run in the browser.
  const browserCode = [
    ...sourceFiles(join(ROOT, 'sanity')),
    join(ROOT, 'sanity.config.js'),
    ...[...sourceFiles(join(ROOT, 'app')), ...sourceFiles(join(ROOT, 'lib'))].filter((file) =>
      /^\s*['"]use client['"]/m.test(readFileSync(file, 'utf8').slice(0, 200))
    ),
  ]
  const offenders = browserCode
    .filter((file) => readFileSync(file, 'utf8').includes(SANITY_READ_TOKEN_ENV))
    .map((file) => relative(ROOT, file))
  assert.deepEqual(offenders, [])

  const everywhere = [
    ...sourceFiles(join(ROOT, 'app')),
    ...sourceFiles(join(ROOT, 'lib')),
    ...sourceFiles(join(ROOT, 'sanity')),
    ...sourceFiles(join(ROOT, 'scripts')),
    join(ROOT, 'next.config.js'),
    join(ROOT, 'sanity.config.js'),
    join(ROOT, 'sanity.cli.js'),
  ]
  const exposed = everywhere
    .filter((file) => /(NEXT_PUBLIC_|SANITY_STUDIO_)[A-Z_]*READ_TOKEN/.test(readFileSync(file, 'utf8')))
    .map((file) => relative(ROOT, file))
  assert.deepEqual(exposed, [])
})

// lib/sanity.js reads the environment when it loads, so each state gets its own process.
function clientConfigs(env) {
  const script = `
    const { client, liveClient, writeClient } = await import('./lib/sanity.js')
    const pick = (c) => ({ token: c.config().token ?? null, perspective: c.config().perspective ?? null, useCdn: c.config().useCdn })
    console.log(JSON.stringify({ client: pick(client), liveClient: pick(liveClient), writeClient: pick(writeClient) }))
  `
  const output = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: ROOT,
    env: {
      PATH: process.env.PATH,
      NEXT_PUBLIC_SANITY_PROJECT_ID: 'abc123',
      NEXT_PUBLIC_SANITY_DATASET: 'test',
      ...env,
    },
    encoding: 'utf8',
  })
  return JSON.parse(output.trim().split('\n').pop())
}

test('client and liveClient carry the read token; writeClient keeps the write token', () => {
  const configs = clientConfigs({ SANITY_API_READ_TOKEN: 'read-token', SANITY_API_TOKEN: 'write-token', NODE_ENV: 'production' })
  assert.deepEqual(configs.client, { token: 'read-token', perspective: 'published', useCdn: true })
  assert.deepEqual(configs.liveClient, { token: 'read-token', perspective: 'published', useCdn: false })
  assert.equal(configs.writeClient.token, 'write-token')
  assert.equal(configs.writeClient.useCdn, false)
})

test('without the read token the read clients are exactly as before, even with a write token', () => {
  const configs = clientConfigs({ SANITY_API_TOKEN: 'write-token', NODE_ENV: 'production' })
  assert.deepEqual(configs.client, { token: null, perspective: null, useCdn: true })
  assert.deepEqual(configs.liveClient, { token: null, perspective: null, useCdn: false })
  assert.equal(configs.writeClient.token, 'write-token')
})

test('every Sanity client in app/ and lib/ is one of the shared ones', () => {
  // A client built elsewhere would read without the token and see nothing in a private dataset.
  const builders = [...sourceFiles(join(ROOT, 'app')), ...sourceFiles(join(ROOT, 'lib'))]
    .filter((file) => /\bcreateClient\s*\(/.test(readFileSync(file, 'utf8')))
    .map((file) => relative(ROOT, file))
    .sort()
  assert.deepEqual(builders, ['lib/sanity.js', 'lib/sanity/client.js'])

  assert.match(read('lib/sanity/client.js'), /token:\s*process\.env\.SANITY_API_TOKEN/)
})

test('scripts that build their own client give it a token', () => {
  const offenders = sourceFiles(join(ROOT, 'scripts'))
    .filter((file) => {
      const source = readFileSync(file, 'utf8')
      return /\bcreateClient\s*\(/.test(source) && !/createClient\s*\(\s*\{[^}]*\btoken\b/s.test(source)
    })
    .map((file) => relative(ROOT, file))
  assert.deepEqual(offenders, [])
})

test('every workflow that passes the write token to a script also passes the read token', () => {
  const dir = join(ROOT, '.github', 'workflows')
  const offenders = readdirSync(dir)
    .filter((name) => /\.ya?ml$/.test(name))
    .filter((name) => {
      const source = readFileSync(join(dir, name), 'utf8')
      const writes = (source.match(/^\s*SANITY_API_TOKEN: \$\{\{ secrets\.SANITY_API_TOKEN \}\}/gm) || []).length
      const reads = (source.match(/^\s*SANITY_API_READ_TOKEN: \$\{\{ secrets\.SANITY_API_READ_TOKEN \}\}/gm) || []).length
      return writes > reads
    })
  assert.deepEqual(offenders, [])
})

test('a missing Site Settings document stops the caller and names the fix', () => {
  const settings = { _id: 'siteSettings' }
  assert.equal(assertSiteSettingsLoaded(settings, {}), settings)

  for (const empty of [null, undefined, '']) {
    assert.throws(
      () => assertSiteSettingsLoaded(empty, {}),
      (error) => error instanceof SanityReadAccessError && /If the dataset is private, set SANITY_API_READ_TOKEN/.test(error.message)
    )
  }
  assert.throws(
    () => assertSiteSettingsLoaded(null, { SANITY_API_READ_TOKEN: 'read-token' }),
    (error) => error instanceof SanityReadAccessError && /is set, so check that it is a Viewer token/.test(error.message)
  )
})

test('pages and the publication refresh stop when the dataset cannot be read', () => {
  // An unreadable dataset looks empty. These callers would otherwise publish that
  // emptiness: the layout as blank pages, the refresh as an empty publication cache.
  for (const path of ['app/layout.js', 'scripts/refresh-pubmed-cache.js', 'app/api/pubmed/refresh/route.js']) {
    assert.match(read(path), /assertSiteSettingsLoaded\(await sanityFetch\(/, path)
  }
  assert.equal((read('app/layout.js').match(/assertSiteSettingsLoaded\(await sanityFetch\(queries\.publicSiteSettings\)\)/g) || []).length, 2)
})

test('a signed-in admin can see whether the deployment carries the read token', () => {
  // Both answers of /api/admin/access (Microsoft session and bearer session) report it,
  // as a boolean only, and only after the access checks.
  const source = read('app/api/admin/access/route.js')
  assert.equal((source.match(/datasetReadToken: datasetReadToken\(\)/g) || []).length, 2)
  assert.match(source, /return Boolean\(resolveSanityReadToken\(\)\)/)
  assert.ok(source.indexOf('Not authorized for admin access.') < source.indexOf('datasetReadToken: datasetReadToken()'))
})

test('the access check covers real record types and builds count-only queries', () => {
  for (const type of PRIVATE_RECORD_TYPES) {
    assert.ok(existsSync(join(ROOT, 'sanity', 'schemas', `${type}.js`)), `${type} has a schema`)
  }
  for (const type of SESSION_TYPES) {
    assert.ok(PRIVATE_RECORD_TYPES.includes(type), `${type} is checked`)
  }

  const query = buildAnonymousCountQuery(['updateSubscriber'])
  assert.equal(query, '{ "total": count(*[]), "updateSubscriber": count(*[_type == "updateSubscriber"]) }')
})

test('the access check reports visibility and what is wrong', () => {
  const readable = { siteSettings: 1, drafts: 0 }

  assert.deepEqual(summarizeDatasetAccess({ anonymous: { total: 1010 }, server: readable }), {
    visibility: 'public',
    anonymousTotal: 1010,
    problems: [],
  })
  assert.deepEqual(summarizeDatasetAccess({ anonymous: { total: 0 }, server: readable, hasReadToken: true, expect: 'private' }), {
    visibility: 'private',
    anonymousTotal: 0,
    problems: [],
  })

  const stillPublic = summarizeDatasetAccess({ anonymous: { total: 3 }, server: readable, hasReadToken: true, expect: 'private' })
  assert.equal(stillPublic.problems.length, 1)
  assert.match(stillPublic.problems[0], /3 document\(s\) can be read without a token/)

  const noToken = summarizeDatasetAccess({ anonymous: { total: 0 }, server: { siteSettings: 0, drafts: 0 } })
  assert.match(noToken.problems[0], /SANITY_API_READ_TOKEN is not set/)

  const badToken = summarizeDatasetAccess({ anonymous: { total: 0 }, server: { siteSettings: 0 }, hasReadToken: true })
  assert.match(badToken.problems[0], /Check that it is a Viewer token/)

  const drafts = summarizeDatasetAccess({ anonymous: { total: 0 }, server: { siteSettings: 1, drafts: 2 }, hasReadToken: true })
  assert.match(drafts.problems[0], /returned 2 draft\(s\)/)
})

test('a subscriber record, its draft and its release copy get one new preference token', () => {
  assert.equal(publishedIdOf('abc'), 'abc')
  assert.equal(publishedIdOf('drafts.abc'), 'abc')
  assert.equal(publishedIdOf('versions.r123.abc'), 'abc')

  let next = 0
  const { patches, people } = planManageTokenRotation(
    [
      { _id: 'a', _rev: '1' },
      { _id: 'drafts.a', _rev: '2' },
      { _id: 'versions.r1.a', _rev: '3' },
      { _id: 'drafts.never-published', _rev: '4' },
      { _id: 'b', _rev: '5' },
      { _id: 'no-revision' },
    ],
    () => `token-${(next += 1)}`
  )
  assert.equal(people, 3)
  assert.deepEqual(patches, [
    { id: 'a', rev: '1', manageToken: 'token-1' },
    { id: 'drafts.a', rev: '2', manageToken: 'token-1' },
    { id: 'versions.r1.a', rev: '3', manageToken: 'token-1' },
    { id: 'drafts.never-published', rev: '4', manageToken: 'token-2' },
    { id: 'b', rev: '5', manageToken: 'token-3' },
  ])
})

test('rotation is a dry run unless --apply is given, and needs a choice of what to rotate', () => {
  assert.deepEqual(parseRotationArgs(['--sessions']), {
    sessions: true,
    manageTokens: false,
    apply: false,
    evenIfPublic: false,
  })
  assert.deepEqual(parseRotationArgs(['--sessions', '--manage-tokens', '--apply']), {
    sessions: true,
    manageTokens: true,
    apply: true,
    evenIfPublic: false,
  })
  assert.throws(() => parseRotationArgs(['--apply']), /Choose what to rotate/)
  assert.throws(() => parseRotationArgs(['--sessions', '--aply']), /Unknown option: --aply/)

  // The script never reads the values it replaces or the addresses they belong to.
  const source = read('scripts/rotate-access-tokens.js')
  const fetches = source.match(/\.fetch\(\s*'[^']*'/g) || []
  assert.equal(fetches.length, 2)
  for (const call of fetches) assert.match(call, /count\(|\{ _id, _rev \}/)
})
