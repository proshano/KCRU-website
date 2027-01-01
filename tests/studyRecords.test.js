import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { evaluate, parse } from 'groq-js'
import { onePerStudy, publishedOnly, publishedStudyId, studyReference } from '../lib/studyRecords.js'

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
}

const route = source('app/api/trials/manage/route.js')

// What a read with the write token returns: two published studies with unpublished Studio edits
// (one id sorts before `drafts.`, the other after it), a study that was never published, and a
// copy in a content release.
const study = (_id, title, nctId) => ({ _id, _type: 'trialSummary', status: 'recruiting', title, nctId })
const dataset = [
  study('drafts.alpha', 'Alpha, edited', 'NCT00000001'),
  study('alpha', 'Alpha', 'NCT00000001'),
  study('versions.release.alpha', 'Alpha, scheduled', 'NCT00000001'),
  study('drafts.bravo', 'Bravo', 'NCT00000002'),
  study('foxtrot', 'Foxtrot', 'NCT00000003'),
  study('drafts.foxtrot', 'Foxtrot, edited', 'NCT00000003'),
]

async function run(query, params = {}, docs = dataset) {
  const groq = query.replace('${STUDY_STAFF_PROJECTION}', '_id, title')
  return (await evaluate(parse(groq, { params }), { dataset: docs, params })).get()
}

test('the Study Manager lists each study once, and a draft only when nothing is published', async () => {
  const rows = await run(route.match(/const STUDY_LIST_QUERY = `([^`]+)`/)[1])

  assert.deepEqual(onePerStudy(rows).map((row) => row._id), ['alpha', 'drafts.bravo', 'foxtrot'])
  assert.match(route, /trials: onePerStudy\(trialsRaw \|\| \[\]\)/)
})

test('a study is not a duplicate of its own Studio draft', async () => {
  const lookup = route.match(/function findDuplicateNctId\([\s\S]*?\n}\n/)[0]
  const query = lookup.match(/`([^`]+)`/)[1]
  // This one is read without the token, which returns only published records.
  const published = dataset.filter((doc) => !doc._id.includes('.'))
  const duplicateOf = async (id) => {
    const params = { nctId: 'NCT00000001', excludeId: publishedStudyId(id) }
    return (await run(query, params, published))?._id
  }

  assert.equal(await duplicateOf('alpha'), undefined)
  assert.equal(await duplicateOf('drafts.alpha'), undefined)
  assert.equal(await duplicateOf('foxtrot'), 'alpha')
  assert.equal(await duplicateOf(undefined), 'alpha', 'a new study has no id yet')
  assert.match(lookup, /excludeId: publishedStudyId\(excludeId\)/)

  // The Study Manager runs the same check over its rows before it sends anything.
  const check = source('app/trials/manage/StudyManagerClient.js').match(/function findDuplicateByNctId\([\s\S]*?\n  }\n/)[0]
  assert.match(check, /const excluded = publishedStudyId\(excludeId\)/)
  assert.match(check, /publishedStudyId\(trial\?\._id\) !== excluded/)
})

test('a submitted change is compared with the published study, and with the draft when there is none', async () => {
  // A form can hold the id of a draft: one autosaved while both copies were listed, or a study
  // published since.
  const lookup = route.match(/function fetchCurrentStudy\([\s\S]*?\n}\n/)[0]
  for (const [id, current] of [['alpha', 'alpha'], ['foxtrot', 'foxtrot'], ['bravo', 'drafts.bravo']]) {
    const records = await run(lookup.match(/`([^`]+)`/)[1], { ids: [id, `drafts.${id}`] })
    assert.deepEqual(onePerStudy(records).map((record) => record._id), [current])
  }

  assert.match(lookup, /return onePerStudy\(records \|\| \[\]\)\[0\] \|\| null/)
})

test('a submission refers to the published id of its study, weakly while only the draft exists', () => {
  assert.deepEqual(studyReference('alpha'), { _type: 'reference', _ref: 'alpha' })
  assert.deepEqual(studyReference('drafts.bravo'), { _type: 'reference', _ref: 'bravo', _weak: true })
})

test('the study forms offer published investigators, sites, and areas only, each once', () => {
  assert.deepEqual(publishedOnly(dataset).map((record) => record._id), ['alpha', 'foxtrot'])
  assert.deepEqual(publishedOnly(null), [])

  // The Study Manager, then the approval editor. Both take their sites from fetchSites.
  assert.match(route, /areas: publishedOnly\(areas\), researchers: publishedOnly\(researchers\), sites }/)
  const editor = source('app/api/trials/approvals/submission/route.js')
  assert.match(editor, /areas: publishedOnly\(areasRaw\),\s+researchers: publishedOnly\(researchersRaw\),\s+sites,/)
  assert.match(source('lib/sites.js'), /Array\.isArray\(rows\) \? publishedOnly\(rows\) : \[\]/)
})

test('the study update email lists published studies only, each once', async () => {
  const dispatch = source('app/api/updates/study-email/dispatch/route.js')
  const query = dispatch.match(/function fetchStudies\([\s\S]*?`([^`]+)`/)[1]
  const rows = await run(query.replace("${studyTeamsProjection({ contact: 'full' })}", 'siteTeams'))

  assert.deepEqual(rows.map((row) => row._id), ['alpha', 'foxtrot'])
})
