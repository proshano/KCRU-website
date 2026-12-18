/**
 * Reports who can read the Sanity dataset. It asks for counts only and never
 * fetches or prints a document.
 *
 *   1. Without a token: how many documents an anonymous request can read. A
 *      private dataset answers zero.
 *   2. As the server reads (liveClient in lib/sanity.js, with SANITY_API_READ_TOKEN
 *      when it is set): whether Site Settings can be read, and that no Studio
 *      draft comes back.
 *
 * Usage:
 *   npm run check:dataset-access                        # report; fails only when the server cannot read
 *   npm run check:dataset-access -- --expect=private    # also fails when anything is readable without a token
 */

import { pathToFileURL } from 'node:url'

import { SANITY_READ_TOKEN_ENV } from '../lib/sanityReadAccess.js'

const API_VERSION = '2024-01-01'

// Record types that hold personal details or sign-in state. None of them should be
// readable without a token. Keep this in step with sanity/schemas/ (tests/sanityReadAccess.test.js).
export const PRIVATE_RECORD_TYPES = [
  'updateSubscriber',
  'contactSubmission',
  'studyReferral',
  'studySubmission',
  'studyDraft',
  'adminSession',
  'studyCoordinatorSession',
  'studyApprovalSession',
  'studyUpdateAdminSession',
  'adminCredential',
]

export function buildAnonymousCountQuery(types = PRIVATE_RECORD_TYPES) {
  const perType = types.map((type) => `"${type}": count(*[_type == "${type}"])`)
  return `{ "total": count(*[]), ${perType.join(', ')} }`
}

export const SERVER_COUNT_QUERY =
  '{ "siteSettings": count(*[_type == "siteSettings"]), "drafts": count(*[_id in path("drafts.**")]) }'

// Turns the two sets of counts into a verdict. `expect` is 'private' or empty.
export function summarizeDatasetAccess({ anonymous = {}, server = {}, hasReadToken = false, expect = '' } = {}) {
  const total = Number(anonymous?.total) || 0
  const visibility = total > 0 ? 'public' : 'private'
  const problems = []

  if (!(Number(server?.siteSettings) > 0)) {
    problems.push(
      hasReadToken
        ? `The server cannot read Site Settings with ${SANITY_READ_TOKEN_ENV}. Check that it is a Viewer token for this project and dataset.`
        : `The server cannot read Site Settings and ${SANITY_READ_TOKEN_ENV} is not set in this environment.`
    )
  }
  if (Number(server?.drafts) > 0) {
    problems.push(`The server reader returned ${server.drafts} draft(s). Read clients must use the published perspective.`)
  }
  if (expect === 'private' && visibility !== 'private') {
    problems.push(`${total} document(s) can be read without a token, so the dataset is still public.`)
  }

  return { visibility, anonymousTotal: total, problems }
}

async function fetchAnonymousCounts({ projectId, dataset }) {
  const query = buildAnonymousCountQuery()
  const url = `https://${projectId}.api.sanity.io/v${API_VERSION}/data/query/${dataset}?query=${encodeURIComponent(query)}`
  // Deliberately no Authorization header: this is what anyone on the internet gets.
  const response = await fetch(url)
  if (!response.ok) throw new Error(`The anonymous query failed with HTTP ${response.status}.`)
  const body = await response.json()
  return body?.result || {}
}

async function main() {
  const expectArg = process.argv.slice(2).find((arg) => arg.startsWith('--expect='))
  const expect = expectArg ? expectArg.slice('--expect='.length).trim().toLowerCase() : ''
  if (expect && expect !== 'private') throw new Error('The only supported value is --expect=private.')

  const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID
  const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET
  if (!projectId || !dataset) {
    throw new Error('NEXT_PUBLIC_SANITY_PROJECT_ID and NEXT_PUBLIC_SANITY_DATASET are required.')
  }

  const { liveClient } = await import('../lib/sanity.js')
  const hasReadToken = Boolean(liveClient.config().token)
  const [anonymous, server] = await Promise.all([
    fetchAnonymousCounts({ projectId, dataset }),
    liveClient.fetch(SERVER_COUNT_QUERY),
  ])
  const summary = summarizeDatasetAccess({ anonymous, server, hasReadToken, expect })

  console.log(`Without a token: ${summary.anonymousTotal} document(s) readable. The dataset is ${summary.visibility}.`)
  for (const type of PRIVATE_RECORD_TYPES) {
    const count = Number(anonymous?.[type]) || 0
    if (count > 0) console.log(`  ${type}: ${count}`)
  }
  console.log(
    `Server reader (${hasReadToken ? `${SANITY_READ_TOKEN_ENV} set` : 'no token'}): ` +
      `Site Settings ${Number(server?.siteSettings) > 0 ? 'readable' : 'NOT readable'}, drafts returned: ${Number(server?.drafts) || 0}.`
  )

  if (summary.problems.length) {
    for (const problem of summary.problems) console.error(`Problem: ${problem}`)
    process.exitCode = 1
    return
  }
  console.log('No problems found.')
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isMain) {
  main().catch((error) => {
    console.error('[check-dataset-access] failed', error?.message || error)
    process.exitCode = 1
  })
}
