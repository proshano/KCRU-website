import test from 'node:test'
import assert from 'node:assert/strict'

import {
  PUBLICATION_BROWSER_FIELDS,
  buildPublicationBrowserRecords,
  comparePublicationsByDisplayDate,
  findResearchersForPublication,
  pickProvenanceForPublications,
  toPublicationBrowserRecord,
} from '../lib/publicationUtils.js'
import { getPublicationAnchorId, getPublicationKey, getProvenanceIds } from '../lib/publicationIdentity.js'
import { isPublicationExcluded } from '../lib/publicationExclusions.js'
import { getPublicationYearDetails } from '../lib/publicationYearDetails.js'

const cachedPublication = {
  publicationKey: 'doi:10.1000/abc',
  doi: '10.1000/abc',
  pmid: '123',
  title: 'A trial of something',
  authors: ['Garg AX', 'Jain AK'],
  journal: 'Kidney Journal',
  year: 2026,
  publishedAt: '2026-03-04T00:00:00.000Z',
  url: 'https://doi.org/10.1000/abc',
  laySummary: 'Plain words about the paper.',
  topics: ['Hemodialysis'],
  studyDesign: ['Interventional Study'],
  methodologicalFocus: ['Pragmatic Trial'],
  // Server-only bookkeeping the browser never reads.
  abstract: 'A long abstract that should stay on the server.',
  abstractContentType: 'abstract',
  abstractSource: 'pubmed',
  publicationTypes: ['Journal Article'],
  lastSeenAt: '2026-03-05T00:00:00.000Z',
  missingRuns: 0,
  openAlexId: 'W123',
  pubmedUrl: 'https://pubmed.ncbi.nlm.nih.gov/123/',
  sources: ['pubmed'],
  attributionAuthors: [{ name: 'Garg AX' }],
  exclude: false,
  _key: 'abc',
}

test('toPublicationBrowserRecord keeps the rendered fields and drops server bookkeeping', () => {
  const record = toPublicationBrowserRecord(cachedPublication)

  assert.deepEqual(
    Object.keys(record).sort(),
    PUBLICATION_BROWSER_FIELDS.filter((field) => cachedPublication[field] !== undefined).sort()
  )
  for (const field of ['abstract', 'abstractContentType', 'abstractSource', 'publicationTypes', 'lastSeenAt', 'missingRuns', 'openAlexId', 'pubmedUrl', 'sources', 'attributionAuthors', '_key']) {
    assert.equal(field in record, false, `${field} should not reach the browser`)
  }
  // Identity and anchors survive without sending duplicate keys or sort dates.
  assert.equal(getPublicationKey(record), getPublicationKey(cachedPublication))
  assert.equal(getPublicationAnchorId(record), getPublicationAnchorId(cachedPublication))
  for (const field of ['publicationKey', 'publishedAt', 'pubDate', 'month']) {
    assert.equal(field in record, false)
  }
})

test('the browser keeps server date order and links for papers without a DOI or PMID', () => {
  const papers = [
    { year: 2026, month: 1, title: 'A', publicationKey: 'openalex:W1' },
    { year: 2026, pubDate: 'Jul 2', title: 'Z', openAlexId: 'W2' },
    { year: 2026, month: 3, pmid: '123', publicationKey: 'pmid:123' },
  ].sort(comparePublicationsByDisplayDate)
  const records = buildPublicationBrowserRecords(papers)
  assert.deepEqual(records.map(getPublicationKey), ['openalex:W2', 'pmid:123', 'openalex:W1'])
  assert.deepEqual(records.map(getPublicationAnchorId), papers.map(getPublicationAnchorId))
  assert.equal('publicationKey' in records[1], false)
  assert.ok(records.every(record => !('month' in record) && !('pubDate' in record)))
})

test('toPublicationBrowserRecord omits null values and ignores a missing publication', () => {
  assert.deepEqual(toPublicationBrowserRecord({ title: 'Only a title', doi: null, pmid: undefined }), { title: 'Only a title' })
  assert.deepEqual(toPublicationBrowserRecord(undefined), {})
})

test('a paper the server kept is never excluded again from its browser record', () => {
  // A Comment-typed paper with a real abstract is kept by the server rule; without the
  // abstract the client-side check must not turn it into correspondence.
  const commentary = { pmid: '5', title: 'A substantive commentary', abstract: 'A real abstract.', publicationTypes: ['Comment'] }
  assert.equal(isPublicationExcluded(commentary), false)
  assert.equal(isPublicationExcluded(toPublicationBrowserRecord(commentary)), false)

  const letter = { pmid: '6', title: 'A letter without an abstract', publicationTypes: ['Letter'] }
  assert.equal(isPublicationExcluded(letter), false)
  assert.equal(isPublicationExcluded(toPublicationBrowserRecord(letter)), false)
})

test('pickProvenanceForPublications keeps the entries getProvenanceIds reads', () => {
  const publications = [{ doi: '10.1000/x', pmid: '1' }, { pmid: '2' }, { pmid: '3' }]
  const provenance = { 'doi:10.1000/x': ['r1'], '2': ['r2'], 'doi:10.1000/other': ['r3'] }

  const picked = pickProvenanceForPublications(publications, provenance)

  assert.deepEqual(picked, { 'doi:10.1000/x': ['r1'], '2': ['r2'] })
  for (const publication of publications) {
    const record = toPublicationBrowserRecord(publication)
    assert.deepEqual(getProvenanceIds(record, picked), getProvenanceIds(publication, provenance))
  }
})

test('researcher chips resolve the same from the browser record', () => {
  const researchers = [{ _id: 'r1', name: 'Amit Garg' }, { _id: 'r2', name: 'Arsh Jain' }]
  const provenance = { 'doi:10.1000/abc': ['r2'] }
  const picked = pickProvenanceForPublications([cachedPublication], provenance)

  assert.deepEqual(
    findResearchersForPublication(toPublicationBrowserRecord(cachedPublication), researchers, picked),
    findResearchersForPublication(cachedPublication, researchers, provenance)
  )
})

test('findResearchersForPublication preserves researcher array order and supports repeated cached lookups', () => {
  const researchers = [
    { _id: 'r1', name: 'Amit Garg' },
    { _id: 'r2', name: 'Arsh Jain' },
    { _id: 'r3', name: 'William Clark' },
  ]
  const pubA = { doi: '10.1000/a', authors: ['Clark W', 'Garg AX'] }
  const pubB = { doi: '10.1000/b', authors: ['Jain AK'] }
  const pubC = { doi: '10.1000/c', authors: ['Unknown Author'] }
  const provenance = {
    'doi:10.1000/a': ['r3', 'r1', 'r3', 'missing-id'],
    'doi:10.1000/b': ['r2'],
  }

  assert.deepEqual(
    findResearchersForPublication(pubA, researchers, provenance).map((r) => r._id),
    ['r1', 'r3']
  )
  assert.deepEqual(
    findResearchersForPublication(pubB, researchers, provenance).map((r) => r._id),
    ['r2']
  )
  assert.deepEqual(findResearchersForPublication(pubC, researchers, provenance), [])
  // Author-name fallback when provenance is missing
  assert.deepEqual(
    findResearchersForPublication({ doi: '10.1000/fallback', authors: ['Garg AX'] }, researchers, {}).map((r) => r._id),
    ['r1']
  )
})

test('defer only large older years, retaining keys, filters, outbound links and the original order', () => {
  const papers = Array.from({ length: 21 }, (_, i) => ({
    ...cachedPublication,
    pmid: String(i),
    doi: `10.1000/old-${i}`,
    publicationKey: `doi:10.1000/old-${i}`,
    year: i % 2 ? '2025' : 2025,
  }))
  const latest = papers.map((p, i) => ({ ...p, publicationKey: `pmid:9${i}`, doi: null, pmid: `9${i}`, year: 2026 }))
  const profile = { ...cachedPublication, year: 2023 }
  const source = [...latest, ...papers, profile]
  const records = buildPublicationBrowserRecords(source)
  assert.deepEqual(records.map(getPublicationKey), source.map(getPublicationKey))
  assert.deepEqual(records.slice(0, latest.length), latest.map(toPublicationBrowserRecord))
  assert.deepEqual(records.at(-1), toPublicationBrowserRecord(profile))
  assert.deepEqual(buildPublicationBrowserRecords([cachedPublication, ...papers.slice(0, 20)]),
    [cachedPublication, ...papers.slice(0, 20)].map(toPublicationBrowserRecord))

  const details = getPublicationYearDetails(papers)
  for (const [i, record] of records.slice(latest.length, -1).entries()) {
    const { deferred, ...index } = record
    assert.equal(deferred, true)
    assert.equal('authors' in index, false)
    assert.equal('laySummary' in index, false)
    assert.equal(getPublicationAnchorId(index), getPublicationAnchorId(papers[i]))
    assert.deepEqual({ ...index, ...details[getPublicationKey(index)] }, toPublicationBrowserRecord(papers[i]))
  }
  assert.deepEqual(buildPublicationBrowserRecords([]), [])
})

test('public year details include only author lists and lay summaries of visible papers', () => {
  const details = getPublicationYearDetails([
    cachedPublication,
    { pmid: '5', title: 'A research letter', publicationTypes: ['Letter'] },
    { pmid: '6', exclude: true, laySummary: 'Excluded by the editor' },
    { pmid: '7', title: 'Correction: These data', exclude: false },
    { pmid: '8', publicationTypes: ['Comment'], hasGenuineAbstract: false },
  ])
  assert.deepEqual(details, {
    'doi:10.1000/abc': { authors: cachedPublication.authors, laySummary: cachedPublication.laySummary },
    'pmid:5': { authors: [], laySummary: null },
  })
})
