import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { evaluate, parse } from 'groq-js'

import { PRIVATE_RECORD_TYPES, PRIVATE_SINGLETONS, privateRecordId } from '../lib/privateRecords.js'
import { clearSiteSettings, copyStaffSettings, countVisible, moveStudyContacts } from '../scripts/migrate-private-fields.js'
import { MOVED_TYPES, moveAll } from '../scripts/migrate-private-records.js'

process.env.NEXT_PUBLIC_SANITY_PROJECT_ID ||= 'test-project'
process.env.NEXT_PUBLIC_SANITY_DATASET ||= 'test'
const { queries } = await import('../lib/sanity.js')

const root = new URL('../', import.meta.url)
const source = (path) => readFileSync(new URL(path, root), 'utf8')
const sources = ['app', 'lib', 'scripts'].flatMap((dir) =>
  readdirSync(new URL(dir, root), { recursive: true })
    .filter((file) => file.endsWith('.js'))
    .map((file) => ({ path: `${dir}/${file}`, text: source(`${dir}/${file}`) }))
)

test('a private id names the record type before a dot, and an id that has it stays as it is', () => {
  assert.match(privateRecordId('studyReferral'), /^studyReferral\.[0-9a-f-]{36}$/)
  assert.notEqual(privateRecordId('studyReferral'), privateRecordId('studyReferral'))
  assert.equal(privateRecordId('studyReferral', 'abc'), 'studyReferral.abc')
  assert.equal(privateRecordId('studyReferral', 'studyReferral.abc'), 'studyReferral.abc')
})

test('every new record of these types gets a private id', () => {
  // This one builds the document, and lib/subscriberAdminStore.js gives it its id.
  const buildsOnly = ['lib/subscriberAdmin.js']
  // Studio opens this one by its private id, and nothing else creates it.
  const madeInStudio = ['contactRouting']
  const typeConstants = sources.flatMap(({ text }) => [...text.matchAll(/export const (\w+_TYPE) = '(\w+)'/g)])
  for (const type of PRIVATE_RECORD_TYPES) {
    const constants = typeConstants.filter(([, , value]) => value === type).map(([, name]) => `${name}\\b`)
    const names = [`'${type}'`, ...constants].join('|')
    const count = (text, pattern) => [...text.matchAll(new RegExp(`(?:${pattern})`, 'g'))].length
    const creates = (text) => count(text, `_type: (?:${names})`)
    const creators = sources.filter(({ path, text }) => creates(text) && !buildsOnly.includes(path))
    assert.ok(creators.length > 0 || madeInStudio.includes(type), `nothing creates ${type}`)
    for (const { path, text } of creators) {
      // The last two are private ids that lib/staffSettings.js and lib/studyContacts.js make.
      const ids = count(text, `privateRecordId\\((?:${names})|_id: STAFF_SETTINGS_ID|= studyContactsId\\(`)
      assert.ok(ids >= creates(text), `${path} creates a ${type} without privateRecordId`)
    }
  }
})

test('private records are read with the token', () => {
  // GROQ that looks one of them up: by its type or id, or with one of the shared pieces.
  const looksUp = new RegExp(
    `"(${PRIVATE_RECORD_TYPES.join('|')})["./]|staffSetting\\(|UPDATE_EMAIL_TESTING|STAFF_PROJECTION|contact: 'full'`
  )
  const tokenlessRead = /\b(?:sanityFetch|liveClient\.fetch|sanityClient\.fetch)\(\s*(`[^`]*`|'[^'\n]*'|staffSetting\()/g
  for (const { path, text } of sources) {
    for (const [, query] of text.matchAll(tokenlessRead)) assert.doesNotMatch(query, looksUp, path)
  }

  const shared = Object.keys(queries).filter((name) => looksUp.test(queries[name]))
  assert.deepEqual(shared, ['trialCoordinator'])
  for (const { path, text } of sources) {
    for (const [, reader] of text.matchAll(/([\w.]+)\(queries\.trialCoordinator\b/g)) {
      assert.equal(reader, 'writeClient.fetch', path)
    }
  }
})

test('Studio does not offer to create or duplicate them, or to delete one that has to be there', () => {
  const config = source('sanity.config.js')
  const actions = new Function(
    'PRIVATE_RECORD_TYPES', 'PRIVATE_SINGLETONS',
    `return ${config.match(/actions: (\(actions, [\s\S]*?\n    \}),\n/)[1]}`
  )(PRIVATE_RECORD_TYPES, PRIVATE_SINGLETONS)
  const all = ['publish', 'duplicate', 'delete', 'unpublish'].map((action) => ({ action }))
  const offered = (schemaType) => actions(all, { schemaType }).map(({ action }) => action)

  assert.match(config, /newDocumentOptions: \(templates\) =>\s+templates\.filter\(\(\{ templateId \}\) => !PRIVATE_RECORD_TYPES\.includes\(templateId\)\)/)
  assert.deepEqual(offered('trialSummary'), ['publish', 'duplicate', 'delete', 'unpublish'])
  assert.deepEqual(offered('updateSubscriber'), ['publish', 'delete', 'unpublish'])
  assert.deepEqual(offered('staffSettings'), ['publish'])
})

// Holds documents the way Sanity does: a transaction applies whole or not at all, a stale
// revision or an id in use is a 409, and a document that another one refers to cannot go.
function createClient(documents, { beforeMutate } = {}) {
  let docs = new Map(documents.map((doc) => [doc._id, { _rev: 'r1', ...doc }]))
  const calls = []
  const refuse = (statusCode) => {
    throw Object.assign(new Error('refused: jane@example.org'), { statusCode })
  }
  const apply = (next, { create, patch, delete: remove }) => {
    if (create) {
      if (next.has(create._id)) refuse(409)
      next.set(create._id, { _createdAt: '2027-01-01', ...create, _rev: 'new' })
    }
    if (patch) {
      const doc = structuredClone(next.get(patch.id))
      if (doc._rev !== patch.ifRevisionID) refuse(409)
      const parentOf = (path) => path.split('.').slice(0, -1).reduce((value, key) => value[key], doc)
      const keyOf = (path) => path.split('.').at(-1)
      for (const [path, value] of Object.entries(patch.set || {})) parentOf(path)[keyOf(path)] = value
      for (const path of patch.unset || []) delete parentOf(path)[keyOf(path)]
      next.set(patch.id, { ...doc, _rev: `${doc._rev}+` })
    }
    if (remove) next.delete(remove.id)
  }
  return {
    calls,
    all: () => [...docs.values()],
    get: (id) => docs.get(id),
    edit: (id, fields) => docs.set(id, { ...docs.get(id), ...fields, _rev: 'edited' }),
    async fetch(query, params) {
      return (await evaluate(parse(query, { params }), { dataset: [...docs.values()], params })).get()
    },
    async mutate(mutations, options) {
      calls.push(options)
      beforeMutate?.(this, calls.length)
      const next = new Map(docs)
      for (const mutation of mutations) apply(next, mutation)
      for (const { supersededBy } of next.values()) if (supersededBy && !next.has(supersededBy._ref)) refuse(409)
      if (!options.dryRun) docs = next
    },
  }
}

const jane = { _id: 'jane', _type: 'updateSubscriber', email: 'jane@example.org', manageToken: 'token', _createdAt: '2026-01-01' }
const records = () => [
  { ...jane, _system: { base: { id: 'jane' } }, _updatedAt: '2026-02-01' },
  { ...jane, _id: 'drafts.jane', notes: 'unpublished edit' },
  { _id: 'drafts.studio', _type: 'updateSubscriber', email: 'studio@example.org' },
  { _id: 'updateSubscriber.sam', _type: 'updateSubscriber', email: 'sam@example.org' },
  { _id: 'drafts.sam', _type: 'updateSubscriber', email: 'sam@example.org' },
  { _id: 'first', _type: 'studySubmission', supersededBy: { _type: 'reference', _ref: 'second' } },
  { _id: 'second', _type: 'studySubmission' },
  { _id: 'routing', _type: 'contactRouting' },
  { _id: 'old-session', _type: 'adminSession' },
  { _id: 'adminSession.current', _type: 'adminSession' },
  { _id: 'study', _type: 'trialSummary', title: 'A public study' },
]
const ids = (client) => client.all().map((doc) => doc._id).sort()

test('moves each record with its Studio draft and the references to it, and nothing else', async () => {
  const client = createClient(records())
  const lines = []
  const result = await moveAll(client, { dryRun: false, log: (line) => lines.push(line) })

  assert.deepEqual([result.moved, result.left], [7, 0])
  assert.deepEqual(ids(client), [
    'adminSession.current',
    'adminSession.old-session',
    // Studio opens the only record of its type under this id.
    'contactRouting.main',
    'drafts.updateSubscriber.jane',
    'drafts.updateSubscriber.sam',
    'drafts.updateSubscriber.studio',
    'study',
    'studySubmission.first',
    'studySubmission.second',
    'updateSubscriber.jane',
    'updateSubscriber.sam',
  ])
  assert.deepEqual(client.get('updateSubscriber.jane'), { ...jane, _id: 'updateSubscriber.jane', _rev: 'new' })
  assert.equal(client.get('drafts.updateSubscriber.jane').notes, 'unpublished edit')
  assert.equal(client.get('studySubmission.first').supersededBy._ref, 'studySubmission.second')
  assert.deepEqual(lines, [
    'updateSubscriber: 3 to move',
    'studySubmission: 2 to move',
    'contactRouting: 1 to move',
    'adminSession: 1 to move',
  ])

  // Running it again finds nothing.
  assert.deepEqual((await moveAll(client, { dryRun: false, log: () => {} })).moved, 0)
})

test('a rehearsal has Sanity check every move and changes nothing', async () => {
  const client = createClient(records())
  const before = client.all()
  const result = await moveAll(client, { log: () => {} })

  assert.deepEqual([result.moved, result.left], [7, 0])
  assert.deepEqual(client.calls.map(({ dryRun }) => dryRun), Array(7).fill(true))
  assert.deepEqual(client.all(), before)
})

test('an edit made during the move is kept', async () => {
  const client = createClient([jane], {
    beforeMutate: (self, call) => call === 1 && self.edit('jane', { subscriptionStatus: 'unsubscribed' }),
  })
  await moveAll(client, { dryRun: false, log: () => {} })
  assert.deepEqual(ids(client), ['updateSubscriber.jane'])
  assert.equal(client.get('updateSubscriber.jane').subscriptionStatus, 'unsubscribed')
})

test('a record that cannot be moved safely stays whole, and the reason names nobody', async () => {
  const documents = [
    { ...jane, _id: 'taken' },
    { ...jane, _id: 'updateSubscriber.taken', email: 'other@example.org' },
    { ...jane, _id: 'versions.rSpring.released' },
    { ...jane, _id: 'released' },
    { ...jane, _id: 'referred' },
    { _id: 'note', _type: 'newsPost', about: { _type: 'reference', _ref: 'referred' } },
  ]
  const client = createClient(documents)
  const before = client.all()
  const { moved, left, leftAlone } = await moveAll(client, { dryRun: false, log: () => {} })

  assert.deepEqual([moved, left], [0, 3])
  assert.deepEqual(client.all(), before)
  assert.deepEqual([...leftAlone.keys()].sort(), [
    'updateSubscriber: Sanity refused it (status 409)',
    'updateSubscriber: another record refers to it',
    'updateSubscriber: part of a Studio release',
  ])
})

test('the move covers every type that gets a private id', () => {
  for (const type of PRIVATE_RECORD_TYPES) assert.ok(MOVED_TYPES.includes(type), type)
})

const siteSettings = {
  _id: 'settings',
  _type: 'siteSettings',
  _updatedAt: '2026-12-01',
  studyApprovals: { coordinatorDomain: 'example.org', admins: ['admin@example.org'], coordinatorEmails: ['jane@example.org'] },
  maintenanceMode: { enabled: false, password: 'secret' },
  publicationClassification: { backendUpdatedBy: 'admin@example.org', thresholdsSource: 'Run 1 by admin@example.org' },
}
const write = { dryRun: false }

test('the staff settings are copied first, and then taken out of Site Settings and its Studio draft', async () => {
  const client = createClient([siteSettings, { ...siteSettings, _id: 'drafts.settings', unitName: 'Unpublished edit' }])
  const before = client.all()
  await assert.rejects(clearSiteSettings(client, write), /have not been copied yet/)
  const fields = ['approvalAdmins', 'coordinators', 'maintenancePassword']
  assert.deepEqual(await copyStaffSettings(client), { fields, reason: '' })
  assert.deepEqual(client.all(), before)

  assert.deepEqual(await copyStaffSettings(client, write), { fields, reason: '' })
  const copy = client.get('staffSettings.main')
  assert.deepEqual(
    [copy.approvalAdmins, copy.coordinators, copy.maintenancePassword],
    [['admin@example.org'], ['jane@example.org'], 'secret']
  )
  assert.match((await copyStaffSettings(client, write)).reason, /copied before/)

  // Someone edits the list at /admin/people before the old one is taken out.
  client.edit('staffSettings.main', { coordinators: [] })
  assert.deepEqual(await clearSiteSettings(client, write), { fields, reason: '' })
  for (const id of ['settings', 'drafts.settings']) {
    const { studyApprovals, maintenanceMode, publicationClassification } = client.get(id)
    assert.deepEqual(
      { studyApprovals, maintenanceMode, publicationClassification },
      {
        studyApprovals: { coordinatorDomain: 'example.org' },
        maintenanceMode: { enabled: false },
        publicationClassification: { thresholdsSource: 'Run 1' },
      }
    )
  }
  assert.equal(client.get('drafts.settings').unitName, 'Unpublished edit')
  assert.equal(await countVisible(client), 0)
  assert.deepEqual(await clearSiteSettings(client, write), { fields: [], reason: '' })
})

test('a staff setting that was changed in Studio after the copy is left for a person to look at', async () => {
  const copy = { _id: 'staffSettings.main', _createdAt: '2026-12-15', coordinators: ['jane@example.org'] }
  const changed = { ...siteSettings, studyApprovals: { coordinatorEmails: ['someone.else@example.org'] }, maintenanceMode: {} }
  for (const documents of [
    [{ ...changed, _updatedAt: '2026-12-20' }, copy],
    [{ ...siteSettings, studyApprovals: {}, maintenanceMode: {} }, { ...changed, _id: 'drafts.settings' }, copy],
  ]) {
    const client = createClient(documents)
    const before = client.all()
    const { reason } = await clearSiteSettings(client, write)
    assert.equal(reason, 'another value is in Site Settings or its draft for coordinators')
    assert.deepEqual(client.all(), before)
  }
})

test('the study contacts that are not shown move to a private record, and the others stay', async () => {
  const team = (_key, email, displayPublicly) => ({ _key, contact: { email, displayPublicly } })
  const study = (_id, ...siteTeams) => ({ _id, _type: 'trialSummary', siteTeams })
  const shown = team('uh', 'shown@example.org', true)
  const hidden = team('vh', 'hidden@example.org', false)
  const client = createClient([
    siteSettings,
    study('one', shown, hidden),
    study('drafts.one', shown, hidden),
    study('two', hidden),
    study('drafts.two', team('vh', 'unpublished@example.org')),
    study('three', shown),
    study('versions.release.three', hidden),
  ])
  const before = client.all()
  const expected = {
    moved: 2,
    leftAlone: ['another contact is kept for the same team', 'part of a Studio release'],
  }
  assert.deepEqual(await moveStudyContacts(client), expected)
  assert.deepEqual(client.all(), before)

  assert.deepEqual(await moveStudyContacts(client, write), expected)
  for (const id of ['one', 'drafts.one']) assert.deepEqual(client.get(id).siteTeams, [shown, { _key: 'vh' }])
  assert.deepEqual(client.get('two').siteTeams, [{ _key: 'vh' }])
  for (const id of ['one', 'two']) {
    const [contact] = client.get(`studyContacts.${id}`).teams
    assert.deepEqual([contact._key, contact.email], ['vh', 'hidden@example.org'])
  }
  assert.deepEqual((await moveStudyContacts(client, write)).moved, 0)
})
