import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { evaluate, parse } from 'groq-js'
import { saveStudyContacts, splitTeamContacts } from '../lib/studyContacts.js'
import { previousSlugsAfterMove } from '../lib/studyPagePaths.js'
import nextConfig from '../next.config.js'

process.env.NEXT_PUBLIC_SANITY_PROJECT_ID ||= 'test-project'
process.env.NEXT_PUBLIC_SANITY_DATASET ||= 'test'
const { queries, toSlugParams } = await import('../lib/sanity.js')

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const page = source('app/trials/[slug]/page.js')

const study = (_id, slug, previousSlugs, _createdAt = '2026-01-01') => ({
  _id,
  _type: 'trialSummary',
  _createdAt,
  slug: { _type: 'slug', current: slug },
  ...(previousSlugs && { previousSlugs }),
})

async function ask(query, params, dataset) {
  return (await evaluate(parse(query, { params }), { dataset, params })).get()
}

// The function as written, without the module's `@/` imports, which plain Node cannot resolve.
const applyStudyPatch = new Function(
  'previousSlugsAfterMove', 'saveStudyContacts', 'splitTeamContacts',
  `return ${source('lib/studyApprovals.js').match(/export (async function applyStudyPatch\([\s\S]*?\n}\n)/)[1]}`
)(previousSlugsAfterMove, saveStudyContacts, splitTeamContacts)

// Saves a study over a made-up dataset. Returns what each document was set to, and the slugs whose
// pages get refreshed.
async function save(dataset, studyId, { siteTeams = [], ...values }) {
  const fields = { siteTeams, ...values }
  const written = {}
  const transaction = {
    createOrReplace: ({ _id, ...doc }) => ((written[_id] = doc), transaction),
    delete: () => transaction,
    patch(id, build) {
      const patch = { set: (values) => ((written[id] = values), patch), unset: () => patch }
      build(patch)
      return transaction
    },
    commit: async () => {},
  }
  const writeClient = { fetch: (query, params) => ask(query, params, dataset), transaction: () => transaction }
  return { refreshed: await applyStudyPatch({ writeClient, studyId, fields, unset: ['legacy'] }), written }
}

const slugField = (current) => ({ slug: { _type: 'slug', current } })

test('a study that moves keeps the slugs it had, each once, and not the one it moves to', () => {
  assert.deepEqual(previousSlugsAfterMove(undefined, 'first', 'second'), ['first'])
  assert.deepEqual(previousSlugsAfterMove(['first'], 'second', 'third'), ['first', 'second'])
  assert.deepEqual(previousSlugsAfterMove(['first', 'second'], 'third', 'first'), ['second', 'third'])
  assert.deepEqual(previousSlugsAfterMove(null, 'first', 'second'), ['first'])
})

test('a save with a new slug keeps the published one, in the Studio draft too', async () => {
  // Publishing the draft replaces the published record, so the list has to be in both. The draft's
  // own slug was never public.
  const dataset = [study('one', 'now', ['first']), study('drafts.one', 'unpublished', ['first']), study('two', 'two')]
  const { written, refreshed } = await save(dataset, 'one', { title: 'One', ...slugField('next') })

  const values = { title: 'One', ...slugField('next'), siteTeams: [], previousSlugs: ['first', 'now'] }
  assert.deepEqual(written, { one: values, 'drafts.one': values })
  assert.deepEqual([...new Set(refreshed)].sort(), ['first', 'now', 'unpublished'])
})

test('a save that does not move the page leaves the list alone', async () => {
  const published = [study('one', 'now', ['first'])]
  for (const fields of [slugField('now'), { title: 'No slug sent' }]) {
    assert.deepEqual((await save(published, 'one', fields)).written, { one: { ...fields, siteTeams: [] } })
  }
  // A study that was never published has no old address.
  const { written } = await save([study('drafts.one', 'unpublished')], 'drafts.one', slugField('next'))
  assert.deepEqual(written, { 'drafts.one': { ...slugField('next'), siteTeams: [] } })
})

test('a save takes the contacts that are not shown out of the study and its Studio draft', async () => {
  const shown = { _key: 'uh', contact: { email: 'shown@example.org', displayPublicly: true } }
  const siteTeams = [shown, { _key: 'vh', contact: { email: 'hidden@example.org', displayPublicly: false } }]
  const { written } = await save([study('one', 'now'), study('drafts.one', 'now')], 'drafts.one', { siteTeams })

  const inStudy = { siteTeams: [shown, { _key: 'vh' }] }
  assert.deepEqual(JSON.parse(JSON.stringify(written)), {
    'studyContacts.one': { _type: 'studyContacts', teams: [{ _key: 'vh', email: 'hidden@example.org' }] },
    one: inStudy,
    'drafts.one': inStudy,
  })
})

test('a study is found at the slug it has and at the ones it had', async () => {
  const dataset = [
    study('copy', 'copy-now', ['shared'], '2026-03-01'),
    study('moved', 'moved-now', ['shared', 'given-up'], '2026-01-01'),
    study('holder', 'given-up', undefined, '2026-02-01'),
    // Referrals read this with the token, which also returns Studio drafts and release copies.
    study('drafts.holder', 'given-up', undefined, '2025-01-01'),
    study('versions.release.moved', 'moved-now', ['shared'], '2025-01-01'),
  ]
  for (const name of ['trialBySlug', 'trialCoordinator']) {
    const find = async (slug) => (await ask(queries[name], { slug }, dataset))?._id ?? null
    assert.equal(await find('moved-now'), 'moved', name)
    // The study that has the address now comes before one that gave it up, whichever is older.
    assert.equal(await find('given-up'), 'holder', name)
    // A copy made in Studio inherits the list. The original keeps its old links.
    assert.equal(await find('shared'), 'moved', name)
    assert.equal(await find('unknown'), null, name)
    // groq-js also accepts `slug.current == $slug desc`, which Sanity's API refuses.
    assert.match(queries[name], /order\(select\(slug\.current == \$slug => 0, 1\), _createdAt asc\)/, name)
  }
})

test('the study page sends a visitor from an old address to the current one', () => {
  assert.match(page, /const trialRaw = await fetchTrial\(slug\)[\s\S]*if \(studySlug !== slug\) permanentRedirect\(`\/trials\/\$\{studySlug\}`\)/)
})

test('a deploy prerenders the pages at the current and the old addresses', async () => {
  const dataset = [study('one', 'now', ['first', 'second']), study('two', 'two')]
  const generateStaticParams = new Function(
    'sanityFetch', 'queries', 'toSlugParams',
    `return ${page.match(/export (async function generateStaticParams\([\s\S]*?\n}\n)/)[1]}`
  )((query) => ask(query, {}, dataset), queries, toSlugParams)
  assert.deepEqual((await generateStaticParams()).map(({ slug }) => slug), ['now', 'two', 'first', 'second'])
})

test('an address made by joining the two headers of a redirect leads to the study', async () => {
  const [rule] = await nextConfig.redirects()
  const pattern = new RegExp(`^${rule.source.replace(/:\w+(?=\()/g, '')}$`)
  for (const joined of ['/trials/new-name, /trials/new-name', '/trials/new-name,/trials/new-name']) {
    assert.equal(new URL(joined, 'https://example.org').pathname.match(pattern)?.[1], 'new-name')
  }
  assert.doesNotMatch('/trials/new-name', pattern)
  assert.equal(rule.destination, '/trials/:slug')
})

test('Studio names the slug to keep when someone changes it there', async () => {
  const remind = new Function(
    `return ${source('sanity/schemas/trialSummary.js').match(/async function remindToKeepSlug\([\s\S]*?\n}\n/)[0]}`
  )()
  const dataset = [study('one', 'now')]
  const check = (document) =>
    remind(document.slug, { document, getClient: () => ({ fetch: (query, params) => ask(query, params, dataset) }) })

  assert.match(await check(study('drafts.one', 'next')), /add "now" to Previous URL Slugs/)
  assert.equal(await check(study('drafts.one', 'next', ['now'])), true)
  assert.equal(await check(study('drafts.one', 'now')), true)
  assert.equal(await check(study('drafts.never-published', 'next')), true)
})
