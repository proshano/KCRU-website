/**
 * Moves records about people to private ids (lib/privateRecords.js says what those are).
 *
 * Sanity cannot change a document's id, so each record is copied to its private id and the old
 * copy is deleted. Both happen in one transaction, together with the record's Studio draft and
 * any submission that refers to it, so a record is moved whole or not at all. Nothing in the
 * record changes except its id. A preference link finds its subscriber by token, so links in
 * emails already sent keep working.
 *
 * Old sign-in records move too. Nothing reads them any more, and they can be deleted in Studio.
 * A type there is only one record of gets the id `<type>.main`, where Studio looks for it.
 *
 * Usage:
 *   npm run migrate:private-records              # rehearsal: Sanity checks each move, writes nothing
 *   npm run migrate:private-records -- --apply   # moves them, then asks without a token what is left
 *
 * Running it again is safe: it only looks at records that still have a plain id. It prints
 * counts and never a record's contents, because anyone can read the workflow's log.
 */

import { pathToFileURL } from 'node:url'

import { PRIVATE_RECORD_TYPES, PRIVATE_SINGLETONS, privateRecordId } from '../lib/privateRecords.js'

export const MOVED_TYPES = [
  ...PRIVATE_RECORD_TYPES,
  'adminSession',
  'adminCredential',
  'studyApprovalSession',
  'studyCoordinatorSession',
  'studyUpdateAdminSession',
]

const MAX_ATTEMPTS = 3

const RECORD_QUERY = `{
  "docs": *[_id in $ids],
  "referrers": *[references($id)]{ _id, _rev, "supersededBy": supersededBy._ref }
}`

/** The records that still have a plain id, one entry for a record and its Studio draft. */
export function findPlainRecords(rows = []) {
  const records = new Map()
  for (const { _id, _type } of rows) {
    const id = _id.replace(/^drafts\./, '').replace(/^versions\.[^.]+\./, '')
    if (id.includes('.')) continue
    const record = records.get(id) || { id, type: _type, inRelease: false }
    if (_id.startsWith('versions.')) record.inRelease = true
    records.set(id, record)
  }
  return [...records.values()]
}

/** One transaction that moves a record, its Studio draft, and the references to it. */
export function buildMove({ id, target, docs, referrers }) {
  const rename = (docId) => docId.replace(id, target)
  return [
    // Studio locks a revision the same way when it publishes: there is no such field to unset,
    // but if the record was edited after it was read, Sanity refuses the whole transaction.
    ...docs.map(({ _id, _rev }) => ({
      patch: { id: _id, ifRevisionID: _rev, unset: ['_revision_lock_pseudo_field_'] },
    })),
    ...docs.map(({ _rev, _updatedAt, _system, ...doc }) => ({ create: { ...doc, _id: rename(doc._id) } })),
    ...referrers.map(({ _id, _rev }) => ({
      patch: { id: _id, ifRevisionID: _rev, set: { 'supersededBy._ref': target } },
    })),
    ...docs.map(({ _id }) => ({ delete: { id: _id } })),
  ]
}

/** Resolves to '' once the record is moved (or gone), else to the reason it was left alone. */
export async function moveRecord(client, { id, type, inRelease }, { dryRun = true } = {}) {
  if (inRelease) return 'part of a Studio release'
  const target = privateRecordId(type, PRIVATE_SINGLETONS.includes(type) ? 'main' : id)
  for (let attempt = 1; ; attempt += 1) {
    const { docs, referrers } = await client.fetch(RECORD_QUERY, { id, ids: [id, `drafts.${id}`] })
    if (!docs.length) return ''
    if (referrers.some((doc) => doc.supersededBy !== id)) return 'another record refers to it'
    try {
      await client.mutate(buildMove({ id, target, docs, referrers }), {
        dryRun,
        returnDocuments: false,
        visibility: 'sync',
      })
      return ''
    } catch (error) {
      // 409 usually means that someone changed the record in between, so read it again.
      if (error?.statusCode !== 409 || attempt === MAX_ATTEMPTS) {
        return `Sanity refused it (status ${error?.statusCode || 'unknown'})`
      }
    }
  }
}

export async function moveAll(client, { dryRun = true, log = console.log } = {}) {
  const records = findPlainRecords(await client.fetch('*[_type in $types]{ _id, _type }', { types: MOVED_TYPES }))
  const leftAlone = new Map()
  for (const type of MOVED_TYPES) {
    const ofType = records.filter((record) => record.type === type)
    if (ofType.length) log(`${type}: ${ofType.length} to move`)
    for (const record of ofType) {
      const reason = await moveRecord(client, record, { dryRun })
      if (!reason) continue
      const line = `${type}: ${reason}`
      leftAlone.set(line, (leftAlone.get(line) || 0) + 1)
    }
  }
  const left = [...leftAlone.values()].reduce((sum, count) => sum + count, 0)
  return { moved: records.length - left, left, leftAlone }
}

async function main() {
  const dryRun = !process.argv.slice(2).includes('--apply')
  const { liveClient, writeClient } = await import('../lib/sanity.js')
  if (!writeClient.config().token) throw new Error('SANITY_API_TOKEN is required.')

  const { moved, left, leftAlone } = await moveAll(writeClient, { dryRun })
  for (const [line, count] of leftAlone) console.error(`Left alone: ${count} ${line}`)
  console.log(
    dryRun
      ? `Rehearsal: Sanity accepted ${moved} moves and refused or skipped ${left}. Nothing was written.`
      : `Moved ${moved} records and left ${left} alone.`
  )

  let visible = 0
  if (!dryRun) {
    visible = await liveClient.fetch('count(*[_type in $types])', { types: MOVED_TYPES })
    console.log(`Records of these types that Sanity shows without a token: ${visible}.`)
  }
  if (left || visible) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    // The message of a failed request can name records, so print only its status.
    console.error(
      error?.statusCode
        ? `Sanity answered with status ${error.statusCode}.`
        : String(error?.message).replace(/https?:\S+/g, 'Sanity')
    )
    process.exit(1)
  })
}
