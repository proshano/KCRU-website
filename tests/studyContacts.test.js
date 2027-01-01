import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluate, parse } from 'groq-js'

import { SUBMITTED_STUDY } from '../lib/studyRecords.js'
import { resolveStudyTeams } from '../lib/studyTeams.js'

process.env.NEXT_PUBLIC_SANITY_PROJECT_ID ||= 'test-project'
process.env.NEXT_PUBLIC_SANITY_DATASET ||= 'test'
const { STUDY_TEAMS_STAFF_PROJECTION, queries } = await import('../lib/sanity.js')

const team = (_key, contact) => ({ _key, status: 'enrolling', acceptsReferrals: true, ...(contact && { contact }) })
const shown = team('uh', { email: 'shown@example.org', displayPublicly: true })
const study = (_id, ...siteTeams) => ({ _id, _type: 'trialSummary', slug: { current: _id }, status: 'recruiting', siteTeams })
const dataset = [
  study('one', shown, team('vh')),
  study('drafts.one', shown, team('vh')),
  { _id: 'studyContacts.one', _type: 'studyContacts', teams: [{ _key: 'vh', email: 'hidden@example.org' }] },
  // Someone added this contact in Studio and did not show it.
  study('two', team('vh', { email: 'left@example.org' })),
  { _id: 'studySubmission.one', _type: 'studySubmission', studyRef: { _type: 'reference', _ref: 'one' } },
]

async function ask(query, params, documents = dataset) {
  return (await evaluate(parse(query, { params }), { dataset: documents, params })).get()
}

const emails = (teams) => teams.map(({ contact }) => contact?.email ?? null)

test('staff reads find the contacts that are not shown, also for a Studio draft and a submission', async () => {
  const studies = await ask(`*[_type == "trialSummary"]{ _id, ${STUDY_TEAMS_STAFF_PROJECTION} }`)
  assert.deepEqual(
    Object.fromEntries(studies.map(({ _id, siteTeams }) => [_id, emails(siteTeams)])),
    {
      one: ['shown@example.org', 'hidden@example.org'],
      'drafts.one': ['shown@example.org', 'hidden@example.org'],
      two: ['left@example.org'],
    }
  )
  const [submission] = await ask(`*[_type == "studySubmission"]{ "study": ${SUBMITTED_STUDY} { ${STUDY_TEAMS_STAFF_PROJECTION} } }`)
  assert.deepEqual(emails(submission.study.siteTeams), ['shown@example.org', 'hidden@example.org'])

  const teams = resolveStudyTeams(await ask(queries.trialCoordinator, { slug: 'one' }))
  assert.deepEqual(emails(teams), ['shown@example.org', 'hidden@example.org'])
  assert.deepEqual(teams.map((each) => each.canReceiveReferrals), [true, true])
})

test('a visitor gets only the contacts that are shown, and can refer to every team that accepts it', async () => {
  // Sanity returns a document with a dot in its id only to a request with the token.
  const documents = dataset.filter(({ _id }) => !_id.includes('.'))
  const teamsOf = async (slug) => resolveStudyTeams(await ask(queries.trialBySlug, { slug }, documents))

  const teams = await teamsOf('one')
  assert.deepEqual(emails(teams), ['shown@example.org', null])
  assert.deepEqual(teams.map((each) => each.canReceiveReferrals), [true, true])
  assert.deepEqual(emails(await teamsOf('two')), [null])
})
