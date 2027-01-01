import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import { evaluate, parse } from 'groq-js'

import { PRIVATE_RECORD_TYPES, privateRecordId } from '../lib/privateRecords.js'
import { MOVED_TYPES, moveAll } from '../scripts/migrate-private-records.js'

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

test('every new record about a person gets a private id', () => {
  // This one builds the document, and lib/subscriberAdminStore.js gives it its id.
  const buildsOnly = ['lib/subscriberAdmin.js']
  for (const type of PRIVATE_RECORD_TYPES) {
    const creators = sources.filter(
      ({ path, text }) => text.includes(`_type: '${type}'`) && !buildsOnly.includes(path)
    )
    assert.ok(creators.length > 0, `nothing creates ${type}`)
    for (const { path, text } of creators) {
      const created = text.split(`_type: '${type}'`).length
      const ids = text.split(`privateRecordId('${type}'`).length
      assert.ok(ids >= created, `${path} creates a ${type} without privateRecordId`)
    }
  }
})

test('records about people are read with the token', () => {
  const tokenlessRead = /\b(?:sanityFetch|liveClient\.fetch|sanityClient\.fetch)\(\s*(`[^`]*`|'[^'\n]*')/g
  for (const { path, text } of sources) {
    for (const [, query] of text.matchAll(tokenlessRead)) {
      const type = PRIVATE_RECORD_TYPES.find((name) => query.includes(`"${name}"`))
      assert.equal(type, undefined, `${path} reads ${type} without a token`)
    }
  }
  // The shared queries are all read through sanityFetch.
  for (const type of PRIVATE_RECORD_TYPES) assert.ok(!source('lib/sanity.js').includes(`"${type}"`), type)
})

test('Studio does not offer to create or duplicate them', () => {
  const [, creating, actions] = source('sanity.config.js').match(/newDocumentOptions: ([\s\S]*?),\n\s+actions: ([\s\S]*?),\n/)
  assert.match(creating, /!PRIVATE_RECORD_TYPES\.includes\(templateId\)/)
  assert.match(actions, /PRIVATE_RECORD_TYPES\.includes\(schemaType\) \? .*'duplicate'/)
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
      next.set(create._id, { ...create, _rev: 'new' })
    }
    if (patch) {
      const doc = structuredClone(next.get(patch.id))
      if (doc._rev !== patch.ifRevisionID) refuse(409)
      if (patch.set) doc.supersededBy._ref = patch.set['supersededBy._ref']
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
  { _id: 'old-session', _type: 'adminSession' },
  { _id: 'adminSession.current', _type: 'adminSession' },
  { _id: 'study', _type: 'trialSummary', title: 'A public study' },
]
const ids = (client) => client.all().map((doc) => doc._id).sort()

test('moves each record with its Studio draft and the references to it, and nothing else', async () => {
  const client = createClient(records())
  const lines = []
  const result = await moveAll(client, { dryRun: false, log: (line) => lines.push(line) })

  assert.deepEqual([result.moved, result.left], [6, 0])
  assert.deepEqual(ids(client), [
    'adminSession.current',
    'adminSession.old-session',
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
  assert.deepEqual(lines, ['updateSubscriber: 3 to move', 'studySubmission: 2 to move', 'adminSession: 1 to move'])

  // Running it again finds nothing.
  assert.deepEqual((await moveAll(client, { dryRun: false, log: () => {} })).moved, 0)
})

test('a rehearsal has Sanity check every move and changes nothing', async () => {
  const client = createClient(records())
  const before = client.all()
  const result = await moveAll(client, { log: () => {} })

  assert.deepEqual([result.moved, result.left], [6, 0])
  assert.deepEqual(client.calls.map(({ dryRun }) => dryRun), Array(6).fill(true))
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
