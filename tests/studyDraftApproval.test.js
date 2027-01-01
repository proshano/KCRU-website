// A study that was never published exists only as its Studio draft. These tests take changes to one
// through the Study Manager and the approvals, beside the same changes to a published study.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { evaluate, parse } from 'groq-js'
import * as communicationOptions from '../lib/communicationOptions.js'
import * as html from '../lib/escapeHtml.js'
import * as httpUtils from '../lib/httpUtils.js'
import * as privateRecords from '../lib/privateRecords.js'
import * as studyContacts from '../lib/studyContacts.js'
import * as studyPagePaths from '../lib/studyPagePaths.js'
import * as studyRecords from '../lib/studyRecords.js'
import * as studySubmissions from '../lib/studySubmissions.js'
import * as studyTeams from '../lib/studyTeams.js'

process.env.NEXT_PUBLIC_SANITY_PROJECT_ID ||= 'test-project'
process.env.NEXT_PUBLIC_SANITY_DATASET ||= 'test'
const { STUDY_STAFF_PROJECTION, queries } = await import('../lib/sanity.js')

const ADMIN = 'admin@example.org'

// A server module as written, without its imports, because plain Node cannot resolve the `@/`
// ones. `given` holds what they bring in.
function load(path, given) {
  const code = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/^import [\s\S]*? from '[^']+'\n/gm, '')
  const names = [...code.matchAll(/^export (?:async function|function|const) (\w+)/gm)].map(([, name]) => name)
  return new Function(...Object.keys(given), `${code.replace(/^export /gm, '')}\nreturn { ${names} }`)(...Object.values(given))
}

// A dataset with Sanity's rule for references: one that is not weak needs a record to point at. So
// it cannot be made before that record exists, and the record cannot be deleted while it is there.
function createDataset(records) {
  let docs = new Map(records.map((doc) => [doc._id, doc]))
  const strongLinks = (value) =>
    value && typeof value === 'object'
      ? [...(value._ref && !value._weak ? [value._ref] : []), ...Object.values(value).flatMap(strongLinks)]
      : []
  const write = async (changes) => {
    const next = new Map(docs)
    for (const change of changes) change(next)
    for (const doc of next.values()) {
      for (const id of strongLinks(doc)) if (!next.has(id)) throw new Error(`${doc._id} refers to ${id}, which would be missing`)
    }
    docs = new Map(JSON.parse(JSON.stringify([...next])))
  }
  const patchOf = (id, changes) => {
    const edit = (change) => (changes.push((next) => next.set(id, change({ ...next.get(id) }))), patch)
    const patch = {
      set: (values) => edit((doc) => ({ ...doc, ...values })),
      unset: (fields) => edit((doc) => Object.fromEntries(Object.entries(doc).filter(([field]) => !fields.includes(field)))),
      commit: () => write(changes),
    }
    return patch
  }
  const transaction = () => {
    const changes = []
    const add = (change) => (changes.push(change), steps)
    const steps = {
      create: (doc) => add((next) => next.set(doc._id, doc)),
      createOrReplace: (doc) => add((next) => next.set(doc._id, doc)),
      delete: (id) => add((next) => next.delete(id)),
      patch: (id, build) => (build(patchOf(id, changes)), steps),
      commit: () => write(changes),
    }
    return steps
  }
  const ask = async (dataset, query, params = {}) => (await evaluate(parse(query, { params }), { dataset, params })).get()
  return {
    get: (id) => docs.get(id),
    // Without the token, Sanity returns no record whose id contains a dot.
    sanityFetch: (query, params) => ask([...docs.values()].filter(({ _id }) => !_id.includes('.')), query, params),
    writeClient: {
      config: () => ({ token: 'token' }),
      fetch: (query, params) => ask([...docs.values()], query, params),
      create: (doc) => transaction().create(doc).commit().then(() => doc),
      patch: (id) => patchOf(id, []),
      transaction,
    },
  }
}

const ref = (_ref) => ({ _type: 'reference', _ref })
const study = (_id) => ({
  _id,
  _type: 'trialSummary',
  title: 'Study',
  slug: { _type: 'slug', current: 'study' },
  status: 'recruiting',
  siteTeams: [{ _key: 'team', status: 'enrolling', site: ref('site'), principalInvestigator: ref('lead') }],
})
// The same study as the forms send it.
const form = {
  title: 'Study',
  slug: 'study',
  status: 'recruiting',
  siteTeams: [{ _key: 'team', status: 'enrolling', siteId: 'site', principalInvestigatorId: 'lead' }],
}

function openPortal(...records) {
  const site = { _id: 'site', _type: 'site', name: 'Victoria Hospital', active: true, coordinatesStudies: true }
  const { get, sanityFetch, writeClient } = createDataset([site, { _id: 'lead', _type: 'researcher' }, ...records])
  let email = ''
  const given = {
    ...communicationOptions, ...html, ...httpUtils, ...privateRecords, ...studyContacts,
    ...studyPagePaths, ...studyRecords, ...studySubmissions, ...studyTeams,
    STUDY_STAFF_PROJECTION, sanityFetch, writeClient,
    NextResponse: class { static json = (body, { status = 200 } = {}) => ({ status, ...body }) },
    createAdminTokenSession: async () => ({ token: '' }),
    fetchSites: (fetcher) => fetcher(queries.sites),
    getAdminEmails: async () => [ADMIN],
    getSessionAccess: async () => ({ email, access: {} }),
    hasRequiredAccess: () => true,
    isAdminEmail: async (address) => address === ADMIN,
    resolveSiteIds: (ids) => ids,
    revalidateStudyPages: () => {},
    sendEmail: async () => {},
  }
  const shared = { ...given, ...load('lib/studyApprovals.js', given) }
  const manage = load('app/api/trials/manage/route.js', shared)
  const approvals = load('app/api/trials/approvals/route.js', shared)
  const editor = load('app/api/trials/approvals/submission/route.js', shared)
  const send = (handler, sender, body) => {
    email = sender
    const url = `https://example.org/?${new URLSearchParams(body)}`
    return handler({ url, headers: new Headers(), json: async () => body })
  }
  const change = (sender) => (id, laySummary, basedOnSubmissionId = '') =>
    send(manage.PATCH, sender, { ...form, id, laySummary, basedOnSubmissionId })
  return {
    get,
    list: async () => (await send(manage.GET, 'coordinator@example.org')).trials,
    submit: change('coordinator@example.org'),
    save: change(ADMIN),
    remove: (id) => send(manage.DELETE, ADMIN, { id }),
    approvals: async () => (await send(approvals.GET, ADMIN)).submissions,
    edit: async (submissionId) => (await send(editor.GET, ADMIN, { submissionId })).submission,
    approve: (submissionId) => send(approvals.PATCH, ADMIN, { submissionId, decision: 'approve' }),
    reject: (submissionId) => send(approvals.PATCH, ADMIN, { submissionId, decision: 'reject' }),
    // What "Restore draft" puts back in the coordinator's form.
    restore: () => writeClient.fetch('*[_type == "studyDraft"][0].data'),
    // Studio publishes a study by creating the published record and deleting the draft.
    publish: (id) => writeClient.transaction().create({ ...get(`drafts.${id}`), _id: id }).delete(`drafts.${id}`).commit(),
  }
}

for (const [name, ids] of Object.entries({
  'was never published': ['drafts.one'],
  'is published': ['one'],
  'is published and has unpublished Studio edits': ['one', 'drafts.one'],
})) {
  const published = ids.includes('one')

  test(`coordinators change a study that ${name}, and an admin approves the last change`, async () => {
    const portal = openPortal(...ids.map(study))
    const [{ _id: id }] = await portal.list()
    const first = await portal.submit(id, 'First')
    assert.equal(first.status, 200)
    assert.equal((await portal.list())[0].pendingSubmission._id, first.submissionId)

    // The next change builds on the first and replaces it. One that missed the second is refused.
    const second = await portal.submit(id, 'Second', first.submissionId)
    assert.equal(second.status, 200)
    assert.equal(portal.get(first.submissionId).status, 'superseded')
    assert.equal((await portal.submit(id, 'Third', first.submissionId)).status, 409)

    // The admin sees the latest change, beside the study as it is.
    const shown = [...(await portal.approvals()), await portal.edit(second.submissionId)]
    for (const item of shown) assert.deepEqual([item._id, item.study?._id], [second.submissionId, id])
    assert.equal(shown.length, 2)

    const approved = await portal.approve(second.submissionId)
    assert.deepEqual([approved.status, approved.unpublished], [200, !published])
    assert.equal(portal.get(second.submissionId).status, 'approved')
    for (const stored of ids) assert.equal(portal.get(stored).laySummary, 'Second')
    assert.equal(Boolean(portal.get('one')), published, 'an approval does not publish a study')
  })
}

test('Studio can publish a study while a change is pending, and the change can still be approved', async () => {
  const portal = openPortal(study('drafts.one'))
  const { submissionId } = await portal.submit('drafts.one', 'First')
  await portal.publish('one')
  const [listed] = await portal.list()
  assert.deepEqual([listed._id, listed.pendingSubmission._id], ['one', submissionId])

  const approved = await portal.approve(submissionId)
  assert.deepEqual([approved.status, approved.unpublished], [200, false])
  assert.equal(portal.get('one').laySummary, 'First')
  assert.deepEqual(portal.get(submissionId).studyRef, ref('one'))
})

test('a submission that refers to the draft itself is still found, and approving it lets Studio publish', async () => {
  // Submissions were stored this way before studyReference().
  const submission = (name, submittedAt, studyRef) => ({
    _id: `studySubmission.${name}`,
    _type: 'studySubmission',
    action: 'update',
    status: 'pending',
    submittedAt,
    studyRef,
    payload: { ...form, laySummary: name },
  })
  const old = submission('old', '2026-12-01', ref('drafts.one'))

  const portal = openPortal(study('drafts.one'), old)
  await assert.rejects(portal.publish('one'), /refers to drafts\.one/)
  assert.equal((await portal.list())[0].pendingSubmission._id, old._id)
  assert.equal((await portal.approve(old._id)).status, 200)
  await portal.publish('one')
  assert.equal(portal.get('one').laySummary, 'old')

  const built = openPortal(study('drafts.one'), old)
  assert.equal((await built.submit('drafts.one', 'Next', old._id)).status, 200)
  assert.equal(built.get(old._id).status, 'superseded')

  // Both are changes to one study, so only the newer one is shown and can be approved.
  const newer = submission('newer', '2026-12-02', { ...ref('one'), _weak: true })
  const both = openPortal(study('drafts.one'), old, newer)
  assert.deepEqual((await both.approvals()).map((item) => item._id), [newer._id])
  assert.equal((await both.approve(old._id)).status, 409)
  assert.equal((await both.approve(newer._id)).status, 200)
})

test('a rejected change to a study that was never published can be restored and sent again', async () => {
  const portal = openPortal(study('drafts.one'))
  const first = await portal.submit('drafts.one', 'First')
  assert.equal((await portal.reject(first.submissionId)).status, 200)

  // The restored form has the published id, although the study is listed under the draft's.
  const { id, laySummary } = await portal.restore()
  assert.deepEqual([id, laySummary], ['one', 'First'])
  const again = await portal.submit(id, 'Corrected')
  assert.equal((await portal.list())[0].pendingSubmission._id, again.submissionId)
  assert.equal((await portal.approve(again.submissionId)).status, 200)
  assert.equal(portal.get('drafts.one').laySummary, 'Corrected')
})

test('an admin who saves or removes a study that was never published closes its pending change', async () => {
  for (const act of ['save', 'remove']) {
    const portal = openPortal(study('drafts.one'))
    const { submissionId } = await portal.submit('drafts.one', 'First')
    assert.equal((await portal[act]('drafts.one', 'By the admin')).status, 200, act)
    assert.equal(portal.get(submissionId).status, 'superseded', act)
  }
})

test('a change to a study that is gone is refused, before it is submitted and when it is approved', async () => {
  const portal = openPortal(study('drafts.one'))
  const { submissionId } = await portal.submit('drafts.one', 'First')
  const gone = openPortal(portal.get(submissionId))

  const approved = await gone.approve(submissionId)
  assert.deepEqual([approved.status, approved.error], [404, 'Study not found.'])
  assert.equal(gone.get(submissionId).status, 'pending')

  const submitted = await openPortal().submit('drafts.one', 'First')
  assert.deepEqual([submitted.status, submitted.error], [404, 'Study not found. Refresh the list and try again.'])
})
