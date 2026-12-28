import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { evaluate, parse } from 'groq-js'
import { studyPagePaths } from '../lib/studyPagePaths.js'

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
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
  const dataset = [
    { _id: 'study', _type: 'trialSummary', title: 'Study', slug: { current: 'old-name' } },
    { _id: 'drafts.study', _type: 'trialSummary', title: 'Study', slug: { current: 'new-name' } },
    { _id: 'other', _type: 'trialSummary', title: 'Other', slug: { current: 'other' } },
  ]
  const params = { ids: ['study', 'drafts.study'] }
  const docs = await (await evaluate(parse(query, { params }), { dataset, params })).get()

  assert.deepEqual(docs.map((doc) => doc.slug).sort(), ['new-name', 'old-name'])
  assert.match(route, /revalidateStudyPages\(\.\.\.docs\.map\(\(doc\) => doc\.slug\)\)/)
})

test('the study page reads the study from the live API', () => {
  // The page is rebuilt right after a study is saved or removed and then kept for 12 hours. A
  // copy that the CDN had not refreshed yet would bring a removed study back for that long.
  const page = source('app/trials/[slug]/page.js')
  assert.match(page, /liveClient\.fetch\(queries\.trialBySlug,/)
  assert.doesNotMatch(page, /sanityFetch\(queries\.trialBySlug/)
})
