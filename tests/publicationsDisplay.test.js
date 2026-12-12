import assert from 'node:assert/strict'
import test from 'node:test'

import { evaluate, parse } from 'groq-js'

import { isPublicationExcluded } from '../lib/publicationExclusions.js'

process.env.NEXT_PUBLIC_SANITY_PROJECT_ID ||= 'abc123'
process.env.NEXT_PUBLIC_SANITY_DATASET ||= 'test'

const { liveClient } = await import('../lib/sanity.js')
const {
  fetchAllClassifications,
  fetchClassifications,
  getCachedPublicationsDisplay,
  getHomepagePublicationsDisplay,
  mergeWithClassifications,
} = await import('../lib/publicationsDisplay.js')

const cache = {
  lastRefreshedAt: '2026-10-13T12:00:00Z',
  publications: [
    { pmid: '1', year: 2026, month: 'Jan', exclude: true },
    { pmid: '2', year: 2026, month: 'May', publicationTypes: ['Comment'], abstract: 'Genuine abstract.' },
    { pmid: '3', year: 2026, publicationTypes: ['Comment'] },
    { pmid: '4', year: 2026, title: 'Correction: A study' },
    { pmid: '5', year: 2025, laySummary: '{"summary":"A legacy paper with an embedded exclusion.", "exclude":true}' },
    { doi: '10.1000/hidden', year: 2025 },
    { doi: '10.1000/visible', year: 2025, laySummary: '{"summary":"A paper with an embedded study design.", "study_design":["Observational Study"]}' },
  ],
  provenance: [{ pmid: '1', researcherIds: ['researcher'] }],
}

const classifications = [
  { pmid: '1', exclude: false, topics: ['Hypertension'] },
  { pmid: '3', exclude: false },
  { pmid: '4', exclude: false },
  { publicationKey: 'doi:10.1000/hidden', exclude: true },
]

test('homepage and full display agree on visibility, date order and attribution', async t => {
  const dataset = [
    { _id: 'pubmedCache', _type: 'pubmedCache', ...cache },
    ...classifications.map(doc => ({ _type: 'pubmedClassification', ...doc })),
  ]
  const fetch = t.mock.method(liveClient, 'fetch', async (query, params) => {
    const value = await evaluate(parse(query), { dataset, params })
    return value.get()
  })
  const pending = getCachedPublicationsDisplay()
  assert.equal(fetch.mock.callCount(), 2, 'the cache and classification reads start together')
  const full = await pending
  assert.deepEqual(full.years, ['2026', '2025'])
  assert.equal(full.byYear[2026].length, 4)
  assert.deepEqual(full.stats, { totalPublications: 7, yearsSpan: '2025-2026' })
  assert.equal(full.meta.generatedAt, cache.lastRefreshedAt)
  const visible = full.publications.filter(pub => !isPublicationExcluded(pub))
  assert.deepEqual(visible[1].topics, ['Hypertension'])
  assert.equal(visible[2].laySummary, 'A paper with an embedded study design.')
  assert.deepEqual(visible[2].studyDesign, ['Observational Study'])

  const homepage = getHomepagePublicationsDisplay()
  assert.equal(fetch.mock.callCount(), 4)
  const home = await homepage
  const keys = ['pmid:2', 'pmid:1', 'doi:10.1000/visible']
  assert.deepEqual(visible.map(pub => pub.publicationKey), keys)
  assert.deepEqual(home.publications.map(pub => pub.publicationKey), keys)
  assert.deepEqual(home.provenance, full.provenance)
  assert.deepEqual(home.provenance['pmid:1'], ['researcher'])
})

test('same-day ties stay in browser order when an excluded paper has no PMID', async t => {
  const publications = [
    { title: 'A', year: 2026, pmid: '1' },
    { title: 'B', year: 2026, doi: '10.1000/b', exclude: true },
    { title: 'C', year: 2026, pmid: '3' },
  ]
  t.mock.method(liveClient, 'fetch', async query =>
    query.includes('pubmedClassification') ? [] : { publications })
  const full = await getCachedPublicationsDisplay()
  const home = await getHomepagePublicationsDisplay()
  const visible = full.publications.filter(pub => !isPublicationExcluded(pub))
  assert.deepEqual(home.publications.map(pub => pub.title), visible.map(pub => pub.title))
})

test('legacy classifications clear stale cached fields consistently across all readers', async t => {
  const docs = [null, { pmid: '1' }, { pmid: '2', topics: null, exclude: null }]
  t.mock.method(liveClient, 'fetch', async () => docs)
  const publications = [{ pmid: '1' }, { pmid: '2' }, { pmid: '3' }]
  const empty = { topics: [], studyDesign: [], methodologicalFocus: [], exclude: false }
  for (const index of [
    await fetchClassifications(publications),
    await fetchAllClassifications(),
    await fetchAllClassifications({ excludeOnly: true }),
  ]) {
    assert.deepEqual(index.get('1'), empty)
    assert.deepEqual(index.get('2'), empty)
    assert.equal(index.has('3'), false)
  }
})

test('a missing cache is empty but failed reads reject both renders', async t => {
  let failedRead
  t.mock.method(liveClient, 'fetch', async query => {
    const read = query.includes('pubmedClassification') ? 'classifications' : 'publications'
    if (read === failedRead) throw new Error('Sanity unavailable')
    return read === 'classifications' ? [] : null
  })
  for (const load of [getCachedPublicationsDisplay, getHomepagePublicationsDisplay]) {
    failedRead = undefined
    const empty = await load()
    assert.deepEqual(empty.publications, [])
    assert.equal(empty.meta.awaitingRefresh, true)
    for (failedRead of ['publications', 'classifications']) {
      await assert.rejects(load(), /Sanity unavailable/)
    }
  }
})

test('only a build worker shares a successful display and it can retry a failed read', async t => {
  const phase = process.env.NEXT_PHASE
  let available = false
  const fetch = t.mock.method(liveClient, 'fetch', async query => {
    if (query.includes('pubmedClassification')) return classifications
    if (!available) throw new Error('Cache unavailable')
    return cache
  })
  try {
    process.env.NEXT_PHASE = 'phase-production-build'
    await assert.rejects(getCachedPublicationsDisplay(), /Cache unavailable/)
    available = true
    await Promise.all([getCachedPublicationsDisplay(), getCachedPublicationsDisplay()])
    await getCachedPublicationsDisplay()
    assert.equal(fetch.mock.callCount(), 4)
    process.env.NEXT_PHASE = 'phase-production-server'
    await getCachedPublicationsDisplay()
    await getCachedPublicationsDisplay()
    assert.equal(fetch.mock.callCount(), 8)
  } finally {
    if (phase === undefined) delete process.env.NEXT_PHASE
    else process.env.NEXT_PHASE = phase
  }
})

test('newsletter and refresh still fetch classifications by PMID and DOI', async t => {
  t.mock.method(liveClient, 'fetch', async (query, params) => {
    assert.deepEqual(params, { pmids: ['1'], keys: ['pmid:1', 'doi:10.1000/hidden'] })
    return classifications
  })
  const papers = await mergeWithClassifications([{ pmid: '1', exclude: true }, { doi: '10.1000/hidden' }])
  assert.deepEqual(papers.map(pub => pub.exclude), [false, true])
})
