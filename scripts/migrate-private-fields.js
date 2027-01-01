/**
 * Moves details that only staff need out of public documents and into private records
 * (lib/privateRecords.js says what those are): the staff settings that were in Site Settings
 * (lib/staffSettings.js), and the study contacts that are not shown (lib/studyContacts.js).
 *
 * Usage, in this order:
 *   npm run migrate:private-fields -- --copy --apply   # copies the staff settings
 *   then deploy the site, so that it reads the copy
 *   npm run migrate:private-fields -- --apply          # takes them out of Site Settings, and
 *                                                      # the contacts out of the studies
 *
 * Without --apply each of them is a rehearsal: Sanity checks the changes and writes nothing.
 * Running it again is safe. It prints counts and field names and never a value, because anyone
 * can read the workflow's log.
 */

import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'

import { STAFF_SETTINGS_ID, STAFF_SETTINGS_TYPE } from '../lib/staffSettings.js'
import { STUDY_CONTACTS_TYPE, splitTeamContacts, studyContactsId } from '../lib/studyContacts.js'

// Each staff setting, and where it was in Site Settings.
const MOVED_SETTINGS = {
  approvalAdmins: 'studyApprovals.admins',
  updateAdmins: 'studyUpdates.admins',
  coordinators: 'studyApprovals.coordinatorEmails',
  socialApprovers: 'socialPosting.approverEmails',
  replyToEmail: 'replyToEmail',
  testRecipients: 'updateEmailTesting.recipients',
  digestPilotRecipients: 'researchDigest.pilotRecipients',
  maintenancePassword: 'maintenanceMode.password',
}

const SETTINGS_QUERY = `{
  "settings": *[_type == "siteSettings"]{
    _id, _rev, _updatedAt,
    "staff": { ${Object.entries(MOVED_SETTINGS).map(([name, path]) => `"${name}": ${path}`).join(', ')} },
    "classification": publicationClassification{ backendUpdatedBy, thresholdsSource }
  },
  "copy": *[_id == "${STAFF_SETTINGS_ID}"][0]
}`

// The classifier settings also named whoever changed them.
const BY_SOMEONE = / by \S+@\S+$/

const isPublished = ({ _id }) => !_id.includes('.')
const isSet = (value) => value !== null && value !== undefined
const isSame = (one, other) => isDeepStrictEqual(withoutBlanks(one), withoutBlanks(other))
const withoutBlanks = (contact) => Object.fromEntries(Object.entries(contact).filter(([, value]) => value))

// A commit that Sanity refuses comes back as a reason, without the message, which can name people.
async function commit(client, mutations, dryRun) {
  try {
    await client.mutate(mutations, { dryRun, returnDocuments: false, visibility: 'sync' })
    return ''
  } catch (error) {
    return `Sanity refused it (status ${error?.statusCode || 'unknown'})`
  }
}

/** Copies the staff settings into their private record. Resolves to the fields, or a reason. */
export async function copyStaffSettings(client, { dryRun = true } = {}) {
  const { settings, copy } = await client.fetch(SETTINGS_QUERY)
  if (copy) return { fields: [], reason: 'the staff settings have been copied before' }
  const values = Object.entries(settings.find(isPublished).staff).filter(([, value]) => isSet(value))
  const doc = { _id: STAFF_SETTINGS_ID, _type: STAFF_SETTINGS_TYPE, ...Object.fromEntries(values) }
  return { fields: values.map(([name]) => name), reason: await commit(client, [{ create: doc }], dryRun) }
}

/** Takes the staff settings out of Site Settings and its Studio draft. Resolves to the same. */
export async function clearSiteSettings(client, { dryRun = true } = {}) {
  const { settings, copy } = await client.fetch(SETTINGS_QUERY)
  // Without the copy nobody could sign in. Stop here, before the study contacts are touched.
  if (!copy) throw new Error('The staff settings have not been copied yet. Run this with --copy first.')

  // A value that differs from the copy is safe to drop when it is the one that was copied, which
  // means that the copy has been edited since. Anything else is left for a person to look at.
  const published = settings.find(isPublished)
  const copiedFrom = published._updatedAt < copy._createdAt ? published.staff : copy
  const names = Object.keys(MOVED_SETTINGS)
  const other = names.filter((name) =>
    settings.some(({ staff }) =>
      isSet(staff[name]) && ![copy, copiedFrom].some((source) => isDeepStrictEqual(source[name], staff[name])))
  )
  if (other.length) return { fields: [], reason: `another value is in Site Settings or its draft for ${other.join(', ')}` }

  const fields = names.filter((name) => settings.some(({ staff }) => isSet(staff[name])))
  const mutations = []
  for (const { _id, _rev, staff, classification } of settings) {
    const unset = names.filter((name) => isSet(staff[name])).map((name) => MOVED_SETTINGS[name])
    if (isSet(classification?.backendUpdatedBy)) unset.push('publicationClassification.backendUpdatedBy')
    const patch = { id: _id, ifRevisionID: _rev }
    if (unset.length) patch.unset = unset
    if (BY_SOMEONE.test(classification?.thresholdsSource)) {
      const thresholdsSource = classification.thresholdsSource.replace(BY_SOMEONE, '')
      patch.set = { 'publicationClassification.thresholdsSource': thresholdsSource }
    }
    if (patch.unset || patch.set) mutations.push({ patch })
  }
  return { fields, reason: mutations.length ? await commit(client, mutations, dryRun) : '' }
}

/** Moves the contacts that are not shown. Resolves to the studies moved, and why others were not. */
export async function moveStudyContacts(client, { dryRun = true } = {}) {
  const { studies, records } = await client.fetch(
    `{
      "studies": *[_type == "trialSummary" && defined(siteTeams)]{ _id, _rev, siteTeams },
      "records": *[_type == $type]{ _id, _rev, teams }
    }`,
    { type: STUDY_CONTACTS_TYPE }
  )
  const leftAlone = []
  const moves = new Map()
  // The published study first, because its contact is the one in use.
  for (const study of [...studies.filter(isPublished), ...studies.filter((doc) => !isPublished(doc))]) {
    const { siteTeams, contacts } = splitTeamContacts(study.siteTeams)
    if (!contacts.length) continue
    if (study._id.startsWith('versions.')) {
      leftAlone.push('part of a Studio release')
      continue
    }
    const id = studyContactsId(study._id)
    const record = records.find(({ _id }) => _id === id)
    const move = moves.get(id) || { record, teams: record?.teams || [], patches: [] }
    const known = (contact) => move.teams.find(({ _key }) => _key === contact._key)
    if (contacts.some((contact) => known(contact) && !isSame(known(contact), contact))) {
      leftAlone.push('another contact is kept for the same team')
      continue
    }
    move.teams = [...move.teams, ...contacts.filter((contact) => !known(contact))]
    move.patches.push({ patch: { id: study._id, ifRevisionID: study._rev, set: { siteTeams } } })
    moves.set(id, move)
  }

  let moved = 0
  for (const [_id, { record, teams, patches }] of moves) {
    const save = record
      ? { patch: { id: _id, ifRevisionID: record._rev, set: { teams } } }
      : { create: { _id, _type: STUDY_CONTACTS_TYPE, teams } }
    const reason = await commit(client, [save, ...patches], dryRun)
    if (reason) leftAlone.push(reason)
    else moved += 1
  }
  return { moved, leftAlone }
}

/** How many of these details Sanity shows to the given client. */
export async function countVisible(client) {
  const { settings } = await client.fetch(SETTINGS_QUERY)
  const teams = await client.fetch('*[_type == "trialSummary"].siteTeams[]{ _key, contact }')
  const inSettings = settings.flatMap(({ staff, classification }) => [
    ...Object.values(staff).filter(isSet),
    ...(isSet(classification?.backendUpdatedBy) ? [1] : []),
    ...(BY_SOMEONE.test(classification?.thresholdsSource) ? [1] : []),
  ])
  return inSettings.length + splitTeamContacts(teams.filter(Boolean)).contacts.length
}

async function main() {
  const args = process.argv.slice(2)
  const dryRun = !args.includes('--apply')
  const { liveClient, writeClient } = await import('../lib/sanity.js')
  if (!writeClient.config().token) throw new Error('SANITY_API_TOKEN is required.')
  if (dryRun) console.log('Rehearsal: nothing is written.')

  if (args.includes('--copy')) {
    const { fields, reason } = await copyStaffSettings(writeClient, { dryRun })
    if (reason) throw new Error(`Staff settings left alone: ${reason}.`)
    console.log(`Staff settings copied: ${fields.join(', ')}.`)
    return
  }

  const { fields, reason } = await clearSiteSettings(writeClient, { dryRun })
  console.log(reason ? `Site Settings left alone: ${reason}.` : `Site Settings cleared: ${fields.join(', ') || 'nothing left to clear'}.`)
  const { moved, leftAlone } = await moveStudyContacts(writeClient, { dryRun })
  console.log(`Studies whose contacts were moved: ${moved}.`)
  for (const why of new Set(leftAlone)) {
    console.log(`Left alone: ${leftAlone.filter((each) => each === why).length} (${why}).`)
  }

  let visible = 0
  if (!dryRun) {
    visible = await countVisible(liveClient)
    console.log(`Of these details, Sanity shows without a token: ${visible}.`)
  }
  if (reason || leftAlone.length || visible) process.exitCode = 1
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
