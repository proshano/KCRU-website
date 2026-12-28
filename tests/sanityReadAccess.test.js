import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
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

test('Studio code reads the dataset as the signed-in person', () => {
  // The Studio runs in the browser, so it can hold no token. useClient and getClient send the
  // person's session; a plain request to the data API sends none and gets nothing from a
  // private dataset, which looks like an empty tool and not like an error.
  const offenders = [...sourceFiles(join(ROOT, 'sanity')), join(ROOT, 'sanity.config.js')]
    .filter((file) => /api(cdn)?\.sanity\.io|\/data\/query\//.test(readFileSync(file, 'utf8')))
    .map((file) => relative(ROOT, file))
  assert.deepEqual(offenders, [])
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
