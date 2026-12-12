import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluate, parse } from 'groq-js'

process.env.NEXT_PUBLIC_SANITY_PROJECT_ID ||= 'abc123'
process.env.NEXT_PUBLIC_SANITY_DATASET ||= 'test'

const { liveClient } = await import('../lib/sanity.js')
const { readCache, readDisplayCache, readHomepagePublicationsCache } = await import('../lib/pubmedCache.js')

// Exercise the actual projections, including what crosses the wire before normalization.
function mockCache(t, doc) {
  const dataset = doc ? [{ _type: 'pubmedCache', _id: 'pubmedCache', ...doc }] : []
  const results = []
  t.mock.method(liveClient, 'fetch', async (query, params) => {
    const value = await evaluate(parse(query), { dataset, params })
    const result = await value.get()
    results.push(result)
    return result
  })
  return results
}

test('display reads omit abstracts and refresh history, and the ticker skips authors, summaries and tags', async t => {
  const row = {
    pmid: '101', title: 'Research', year: 2026, month: 'Nov', pubDate: 'Nov 10',
    pubmedUrl: 'https://pubmed.ncbi.nlm.nih.gov/101/',
    abstract: 'Our findings. '.repeat(150), authors: ['Example A'], laySummary: 'The findings.',
    topics: ['Hemodialysis'], studyDesign: ['Trial'], methodologicalFocus: ['Safety'],
    missingRuns: 2, lastSeenAt: '2026-12-01',
  }
  const doc = {
    publications: [row], lastRefreshedAt: '2026-12-09T12:00:00Z', cacheKey: 'abc',
    doiBackfillFailures: [{ doi: '10.1000/x', attempts: 2 }],
    stats: { totalPublications: 1, totalWithSummary: 1 },
  }
  const results = mockCache(t, doc)
  const full = await readCache()
  const display = await readDisplayCache()
  const home = await readHomepagePublicationsCache()

  assert.equal(full.publications[0].abstract, row.abstract.trim())
  assert.equal(full.publications[0].missingRuns, 2)
  assert.equal(full.meta.doiBackfillFailures[0].attempts, 2)
  assert.equal(full.meta.identityMigrationNeeded, true)
  assert.equal(display.key, doc.cacheKey)
  assert.equal(display.meta.summaries.totalWithSummary, 1)
  for (const result of [display, home]) {
    assert.equal(result.generatedAt, doc.lastRefreshedAt)
    assert.equal(result.meta.counts.combined, 1)
    assert.equal(result.publications[0].url, row.pubmedUrl)
    assert.equal(result.publications[0].hasGenuineAbstract, true)
    assert.equal(result.publications[0].month, row.month)
    assert.equal(result.publications[0].pubDate, row.pubDate)
    assert.equal('doiBackfillFailures' in result.meta, false)
  }
  for (const raw of results.slice(1)) {
    assert.equal('doiBackfillFailures' in raw, false)
    assert.equal('abstract' in raw.publications[0], false)
    assert.equal('missingRuns' in raw.publications[0], false)
  }
  for (const key of ['authors', 'laySummary', 'topics', 'studyDesign', 'methodologicalFocus']) {
    assert.deepEqual(display.publications[0][key], row[key])
    assert.equal(key in results[2].publications[0], false)
  }
})

test('both projections honor legacy identities, publication types, abstract content and source priority', async t => {
  const legacySummary = JSON.stringify({ summary: 'Old record', exclude: true })
  mockCache(t, {
    publications: [
      { source: 'crossref', doi: '10.1000/X', title: 'Early', abstract: 'Real abstract' },
      { source: 'pubmed', pmid: '1', doi: '10.1000/x', title: 'Final', pubTypes: ['Comment'] },
      { pmid: '2', pubtype: 'Comment', abstract: 'Body text', abstractContentType: 'article_body' },
      { pmid: '3', publicationType: 'Published Erratum' },
      { pmid: '4', publicationTypes: ['Comment'], abstract: '  \n  ' },
      { pmid: '5', publicationTypes: ['Comment'], abstract: 'Legacy text' },
      { openAlexId: 'W6', laySummary: legacySummary },
      { europePmcId: 'E7', exclude: true },
    ],
    provenance: [
      { pmid: '1', researcherIds: ['r1'] },
      { publicationKey: 'doi:10.1000/x', researcherIds: ['r2'] },
    ],
  })
  for (const read of [readDisplayCache, readHomepagePublicationsCache]) {
    const { publications, provenance } = await read()
    assert.equal(publications[0].title, 'Final')
    assert.equal(publications[0].hasGenuineAbstract, true)
    assert.deepEqual(publications.map(p => p.exclude), [false, true, true, true, false, false, true])
    assert.deepEqual(provenance, { 'doi:10.1000/x': ['r1', 'r2'] })
    assert.equal(publications[5].publicationKey, 'openalex:W6')
    assert.equal(publications[5].laySummary, legacySummary)
    assert.equal(publications[6].publicationKey, 'europepmc:E7')
  }
})

test('a missing singleton is distinct from failed or malformed display reads', async t => {
  const error = new Error('Sanity unavailable')
  const fetch = t.mock.method(liveClient, 'fetch', async () => null)
  for (const read of [readDisplayCache, readHomepagePublicationsCache]) {
    assert.equal(await read(), null)
    fetch.mock.mockImplementationOnce(async () => ({}))
    await assert.rejects(read(), /Invalid PubMed cache/)
    fetch.mock.mockImplementationOnce(async () => { throw error })
    await assert.rejects(read(), error)
  }

  t.mock.method(console, 'error', () => {})
  fetch.mock.mockImplementationOnce(async () => { throw error })
  assert.equal(await readCache(), null)
})
