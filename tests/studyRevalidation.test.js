import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { evaluate, parse } from 'groq-js'
import { studyPagePaths } from '../lib/studyPagePaths.js'

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

// A study whose Studio draft carries another address than its published record, which had one before.
const dataset = [
  { _id: 'study', _type: 'trialSummary', title: 'Study', slug: { current: 'old-name' }, previousSlugs: ['first-name'] },
  { _id: 'drafts.study', _type: 'trialSummary', title: 'Study', slug: { current: 'new-name' } },
  { _id: 'other', _type: 'trialSummary', title: 'Other', slug: { current: 'other' } },
]

async function slugsFrom(query) {
  const params = { ids: ['study', 'drafts.study'] }
  const docs = await (await evaluate(parse(query, { params }), { dataset, params })).get()
  return docs.flatMap((doc) => [doc.slug, ...(doc.previousSlugs || [])]).sort()
}

test('a study write refreshes the home page, the list, and the page at every slug', () => {
  assert.deepEqual(studyPagePaths(['alpha']), ['/', '/trials', '/trials/alpha'])
  assert.deepEqual(studyPagePaths(['alpha', ' alpha ', 'beta']), ['/', '/trials', '/trials/alpha', '/trials/beta'])
  assert.deepEqual(studyPagePaths([null, undefined, '']), ['/', '/trials'])
  assert.deepEqual(studyPagePaths(), ['/', '/trials'])
})

test('removing a study refreshes the pages of its published record and its Studio draft', async () => {
  const route = source('app/api/trials/manage/route.js')
  const query = route.match(/function getStudyDocsForRemoval\([\s\S]*?`([^`]+)`,\n/)[1]

  assert.deepEqual(await slugsFrom(query), ['first-name', 'new-name', 'old-name'])
  assert.match(route, /revalidateStudyPages\(\.\.\.docs\.flatMap\(\(doc\) => \[doc\.slug, \.\.\.\(doc\.previousSlugs \|\| \[\]\)\]\)\)/)
})

test('saving a study also refreshes the pages at the addresses it had before', async () => {
  const approvals = source('lib/studyApprovals.js')
  const patch = approvals.match(/function applyStudyPatch\([\s\S]*?\n}\n/)[0]
  const query = patch.match(/`([^`]+)`,\n/)[1]

  assert.deepEqual(await slugsFrom(query), ['first-name', 'new-name', 'old-name'])
  assert.match(patch, /return docs\.flatMap\(\(doc\) => \[doc\.slug, \.\.\.\(doc\.previousSlugs \|\| \[\]\)\]\)/)

  // A direct publish and both ways to approve a submission pass them on.
  assert.match(approvals, /previousSlugs = await applyStudyPatch\([\s\S]*slugs: \[slugValue, \.\.\.previousSlugs\]/)
  assert.match(
    source('app/api/trials/manage/route.js'),
    /previousSlugs = await applyStudyPatch\([\s\S]*revalidateStudyPages\(slugValue, \.\.\.previousSlugs\)/
  )
  for (const route of ['app/api/trials/approvals/route.js', 'app/api/trials/approvals/quick/route.js']) {
    assert.match(source(route), /revalidateStudyPages\(\.\.\.result\.slugs\)/, route)
  }
})

test('the pages a study write rebuilds read their studies from the live API', () => {
  // They are rebuilt right after a study is saved or removed and then kept for up to 12 hours. A
  // copy that the CDN had not refreshed yet would bring a removed study back for that long.
  const reads = {
    'app/page.js': ['homepageTrials'],
    'app/trials/page.js': ['trialSummaries', 'therapeuticAreas'],
    'app/trials/[slug]/page.js': ['trialBySlug'],
  }
  for (const [path, names] of Object.entries(reads)) {
    const page = source(path)
    for (const name of names) {
      const clients = [...page.matchAll(new RegExp(`([\\w.]+)\\(queries\\.${name}\\b`, 'g'))].map((match) => match[1])
      assert.deepEqual(clients, ['liveClient.fetch'], `${path} reads ${name} once, from the live API`)
    }
  }
})
