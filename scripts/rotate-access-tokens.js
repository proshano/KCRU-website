/**
 * Ends every stored portal session and gives every mailing-list record a new
 * preference link. Run it once after access to the dataset has been tightened, so
 * that values which could be read before stop working.
 *
 *   --sessions        Deletes every stored portal session (the four session types
 *                     below). Staff who sign in with Microsoft are not affected.
 *                     Approval links in emails already sent stop working; the
 *                     approvals page itself still works after signing in.
 *   --manage-tokens   Gives every subscriber a new preference-link token. A record
 *                     and its Studio draft get the same token. Links in emails
 *                     already sent stop working; every later email carries the new
 *                     link, and signing up again with the same address sends one.
 *
 * It prints counts only, never a token or an address. Dry run by default:
 *
 *   npm run rotate:access-tokens -- --sessions --manage-tokens            # dry run
 *   npm run rotate:access-tokens -- --sessions --manage-tokens --apply    # writes
 *
 * An apply is refused while the dataset can still be read without a token, because
 * the new values would be as readable as the old ones (--even-if-public overrides).
 */

import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'

export const SESSION_TYPES = [
  'adminSession',
  'studyCoordinatorSession',
  'studyApprovalSession',
  'studyUpdateAdminSession',
]

const API_VERSION = '2024-01-01'
const PATCHES_PER_TRANSACTION = 100

// `drafts.<id>` and `versions.<release>.<id>` are copies of `<id>`.
export function publishedIdOf(id) {
  const value = String(id || '')
  if (value.startsWith('drafts.')) return value.slice('drafts.'.length)
  if (value.startsWith('versions.')) return value.split('.').slice(2).join('.')
  return value
}

// One new token per person: the published record, its draft and any release
// version share it, so publishing an older copy cannot bring a different link back.
export function planManageTokenRotation(records = [], createToken = randomUUID) {
  const tokenByPerson = new Map()
  const patches = []
  for (const record of records || []) {
    if (!record?._id || !record?._rev) continue
    const person = publishedIdOf(record._id)
    if (!tokenByPerson.has(person)) tokenByPerson.set(person, createToken())
    patches.push({ id: record._id, rev: record._rev, manageToken: tokenByPerson.get(person) })
  }
  return { patches, people: tokenByPerson.size }
}

export function parseRotationArgs(argv = []) {
  const flags = new Set(argv)
  const known = ['--sessions', '--manage-tokens', '--apply', '--even-if-public']
  const unknown = argv.filter((arg) => !known.includes(arg))
  if (unknown.length) throw new Error(`Unknown option: ${unknown.join(', ')}`)
  const options = {
    sessions: flags.has('--sessions'),
    manageTokens: flags.has('--manage-tokens'),
    apply: flags.has('--apply'),
    evenIfPublic: flags.has('--even-if-public'),
  }
  if (!options.sessions && !options.manageTokens) {
    throw new Error('Choose what to rotate: --sessions, --manage-tokens, or both.')
  }
  return options
}

async function countReadableWithoutToken({ projectId, dataset }) {
  const url = `https://${projectId}.api.sanity.io/v${API_VERSION}/data/query/${dataset}?query=${encodeURIComponent('count(*[])')}`
  const response = await fetch(url) // no Authorization header on purpose
  if (!response.ok) throw new Error(`The anonymous query failed with HTTP ${response.status}.`)
  return Number((await response.json())?.result) || 0
}

async function rotateManageTokens(writeClient, patches) {
  for (let start = 0; start < patches.length; start += PATCHES_PER_TRANSACTION) {
    const transaction = writeClient.transaction()
    for (const patch of patches.slice(start, start + PATCHES_PER_TRANSACTION)) {
      // The revision guard makes a record edited since the read fail the batch
      // instead of being overwritten; run the command again to finish.
      transaction.patch(patch.id, (builder) => builder.ifRevisionId(patch.rev).set({ manageToken: patch.manageToken }))
    }
    await transaction.commit({ returnDocuments: false })
  }
}

async function main() {
  const options = parseRotationArgs(process.argv.slice(2))
  const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID
  const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET
  const { writeClient } = await import('../lib/sanity.js')
  if (!writeClient.config().token) throw new Error('SANITY_API_TOKEN is required.')

  const readableWithoutToken = await countReadableWithoutToken({ projectId, dataset })
  if (options.apply && readableWithoutToken > 0 && !options.evenIfPublic) {
    throw new Error(
      `${readableWithoutToken} document(s) can still be read without a token. Make the dataset private first; new values would be as readable as the old ones.`
    )
  }

  const report = { mode: options.apply ? 'apply' : 'dry-run', readableWithoutToken }

  if (options.sessions) {
    const found = await writeClient.fetch('count(*[_type in $types])', { types: SESSION_TYPES })
    report.sessions = { found, deleted: 0 }
    if (options.apply && found > 0) {
      await writeClient.delete({ query: '*[_type in $types]', params: { types: SESSION_TYPES } })
      report.sessions.deleted = found
    }
  }

  if (options.manageTokens) {
    // Ids and revisions only; the old tokens and the addresses are never read.
    const records = await writeClient.fetch('*[_type == "updateSubscriber"]{ _id, _rev }')
    const { patches, people } = planManageTokenRotation(records)
    report.manageTokens = { records: patches.length, people, updated: 0 }
    if (options.apply && patches.length) {
      await rotateManageTokens(writeClient, patches)
      report.manageTokens.updated = patches.length
    }
  }

  console.log(JSON.stringify(report, null, 2))
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  main().catch((error) => {
    console.error('[rotate-access-tokens] failed', error?.message || error)
    process.exitCode = 1
  })
}
