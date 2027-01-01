import { selectFeedPublications } from './publicationFeed.js'
import { privateRecordId } from './privateRecords.js'
import { getProvenanceIds, publicationAnchorFromKey } from './publicationIdentity.js'
import {
  DEFAULT_TEAM_LABEL,
  SOCIAL_NETWORK_X,
  SOCIAL_POST_PROMPT_TYPE,
  SOCIAL_POST_TYPE,
  buildProfilePaperLink,
  chooseSpotlightResearcher,
  collectRecentSpotlights,
  planSocialPostSync,
} from './socialPosting.js'
import { buildSocialPostRecord } from './socialPostingServer.js'
import { staffSetting } from './staffSettings.js'

// Server-only Sanity access for social posting. Pass a non-CDN client
// (writeClient) so approver actions always see the latest revision.

// Loaded lazily so tests can import this module without Sanity credentials.
async function readPublicationCache() {
  const { readCache } = await import('./pubmedCache.js')
  return readCache()
}

const SOCIAL_POST_FIELDS = `
  _id,
  _rev,
  network,
  guid,
  link,
  title,
  journal,
  publishedAt,
  teamMembers,
  hasOtherAuthors,
  teamMemberIds,
  firstAuthorId,
  paperAnchor,
  laySummary,
  proposedText,
  text,
  generatedBy,
  draftedBy,
  draftedAt,
  spotlightResearcherId,
  spotlightName,
  spotlightSlug,
  spotlightReason,
  postLink,
  status,
  createdAt,
  lastNotifiedAt,
  notificationCount,
  approvedBy,
  approvedAt,
  skippedBy,
  skippedAt,
  dismissedBy,
  dismissedAt,
  bufferPostId,
  bufferChannelId,
  dueAt,
  queuedAt,
  queuedBy,
  unqueuedBy,
  unqueuedAt,
  sentAt,
  externalLink,
  lastError,
  lastErrorAt
`

function cleanString(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function normalizeEmails(values) {
  return Array.from(new Set((Array.isArray(values) ? values : [])
    .map((email) => cleanString(email).toLowerCase())
    .filter(Boolean)))
}

export async function fetchSocialPostingSettings(client) {
  // Published settings only, so an unpublished Studio draft cannot switch posting on.
  const settings = await client.fetch(`
    *[_type == "siteSettings" && !(_id in path("drafts.**"))][0] {
      "postToX": socialPosting.postToX,
      "teamLabel": socialPosting.teamLabel,
      "approverEmails": ${staffSetting('socialApprovers')},
      "admins": ${staffSetting('approvalAdmins')},
      llmProvider,
      llmModel
    }
  `)
  const approvers = normalizeEmails(settings?.approverEmails)
  return {
    postToX: settings?.postToX === true,
    teamLabel: cleanString(settings?.teamLabel) || DEFAULT_TEAM_LABEL,
    recipients: approvers.length ? approvers : normalizeEmails(settings?.admins),
    llmProvider: cleanString(settings?.llmProvider),
    llmModel: cleanString(settings?.llmModel),
  }
}

export async function fetchSocialPostRecords(client, network = SOCIAL_NETWORK_X) {
  return client.fetch(`
    *[_type == "${SOCIAL_POST_TYPE}" && network == $network] | order(createdAt desc) {${SOCIAL_POST_FIELDS}}
  `, { network })
}

function markConflict(error) {
  const statusCode = error?.statusCode || error?.response?.statusCode
  if (statusCode === 409 || /revision/i.test(String(error?.message || ''))) error.conflict = true
  return error
}

// Sets non-null fields and unsets null ones, so `lastError: null` clears the field.
function applyFields(patch, fields = {}) {
  const set = {}
  const unset = []
  for (const [key, value] of Object.entries(fields)) {
    if (value === null || value === undefined) unset.push(key)
    else set[key] = value
  }
  let next = Object.keys(set).length ? patch.set(set) : patch
  if (unset.length) next = next.unset(Array.from(new Set(unset)))
  return next
}

async function commitGuarded(writeClient, id, rev, fields) {
  try {
    return await applyFields(writeClient.patch(id).ifRevisionId(rev), fields).commit()
  } catch (error) {
    throw markConflict(error)
  }
}

const SOCIAL_POST_PROMPT_ID = privateRecordId(SOCIAL_POST_PROMPT_TYPE, 'main')

// The approver's custom drafting prompt, edited at /admin/social. Published only, like
// fetchSocialPostingSettings, so an unpublished Studio draft cannot change what approvers
// see or what gets sent to the model.
export async function fetchSocialPostPrompt(client, { id = SOCIAL_POST_PROMPT_ID } = {}) {
  const doc = await client.fetch(
    '*[_id == $id && !(_id in path("drafts.**"))][0] { systemPrompt, updatedBy, updatedAt, _rev }',
    { id }
  )
  return {
    custom: String(doc?.systemPrompt ?? '').trim() || null,
    updatedBy: cleanString(doc?.updatedBy) || null,
    updatedAt: doc?.updatedAt || null,
    rev: doc?._rev || null,
  }
}

// Creates the singleton doc on first use, else patches it, guarded with ifRevisionId(rev)
// when a revision is given. Without one, a document that already exists is *also* treated
// as a conflict: that only happens when the editor was opened before anyone had customized
// the prompt, so writing without a guard would silently overwrite someone else's edit made
// meanwhile.
//
// Sanity's createIfNotExists bumps _rev even when the document already exists, so it must
// never run before an ifRevisionId-guarded patch on the same document (confirmed live: a
// no-op createIfNotExists changes _rev, so a patch guarded with the caller's earlier rev
// then fails with a spurious 409). So the create and patch paths below are mutually
// exclusive, decided by a getDocument read, instead of always calling createIfNotExists first.
async function writeSocialPostPrompt(writeClient, fields, rev, id = SOCIAL_POST_PROMPT_ID) {
  const existing = await writeClient.getDocument(id)
  if (!existing) {
    // create(), not createIfNotExists(): a concurrent creation loses this race with a 409,
    // which markConflict maps to error.conflict, same as a patch conflict below.
    const nonNullFields = Object.fromEntries(
      Object.entries(fields).filter(([, value]) => value !== null && value !== undefined)
    )
    try {
      return await writeClient.create({ _id: id, _type: SOCIAL_POST_PROMPT_TYPE, ...nonNullFields })
    } catch (error) {
      throw markConflict(error)
    }
  }
  if (!rev) {
    const error = new Error('The social post drafting prompt was already changed.')
    error.conflict = true
    throw error
  }
  try {
    return await applyFields(writeClient.patch(id).ifRevisionId(rev), fields).commit()
  } catch (error) {
    throw markConflict(error)
  }
}

function promptWriteFields(actorEmail, now) {
  return {
    updatedBy: cleanString(actorEmail).toLowerCase() || null,
    updatedAt: (now instanceof Date ? now : new Date(now)).toISOString(),
  }
}

export async function saveSocialPostPrompt(writeClient, { text, actorEmail, rev, now = new Date(), id = SOCIAL_POST_PROMPT_ID } = {}) {
  return writeSocialPostPrompt(writeClient, {
    systemPrompt: String(text ?? '').trim(),
    ...promptWriteFields(actorEmail, now),
  }, rev, id)
}

export async function resetSocialPostPrompt(writeClient, { actorEmail, rev, now = new Date(), id = SOCIAL_POST_PROMPT_ID } = {}) {
  return writeSocialPostPrompt(writeClient, {
    systemPrompt: null,
    ...promptWriteFields(actorEmail, now),
  }, rev, id)
}

async function createAll(writeClient, records = []) {
  if (!records.length) return 0
  const transaction = writeClient.transaction()
  for (const record of records) transaction.createIfNotExists(record)
  await transaction.commit()
  return records.length
}

export function createSanitySocialPostStore(writeClient) {
  return {
    async get(id) {
      const document = await writeClient.getDocument(id)
      return document?._type === SOCIAL_POST_TYPE ? document : null
    },
    // Revision-guarded status change; a 409 becomes error.conflict.
    transition(id, rev, fields) {
      return commitGuarded(writeClient, id, rev, fields)
    },
    // Records Buffer's answer while the post is locked in `sending` or `removing`.
    update(id, fields) {
      return applyFields(writeClient.patch(id), fields).commit()
    },
    seed(records) {
      return createAll(writeClient, records)
    },
    createAvailable(records) {
      return createAll(writeClient, records)
    },
    async markNotified(posts = [], now = new Date()) {
      if (!posts.length) return
      const notifiedAt = (now instanceof Date ? now : new Date(now)).toISOString()
      const transaction = writeClient.transaction()
      for (const post of posts) {
        transaction.patch(post._id, (patch) => patch.set({
          lastNotifiedAt: notifiedAt,
          notificationCount: (Number(post.notificationCount) || 0) + 1,
        }))
      }
      await transaction.commit()
    },
  }
}

// The names are used to match the paper's first author, so the first-author rule can pick
// whose profile the post links to.
async function fetchTeamResearchers(client, ids = []) {
  if (!ids.length) return new Map()
  const researchers = await client.fetch(
    '*[_type == "researcher" && _id in $ids] { _id, name, publicationAuthorName, publicationAuthorAliases }',
    { ids }
  )
  return new Map((researchers || []).filter((researcher) => researcher?._id).map((researcher) => [researcher._id, researcher]))
}

// Offers each new feed paper as an `available` record with no post text, or
// with `seed` marks the unrecorded papers `seeded` so they are never offered.
export async function syncSocialPosts({
  client,
  writeClient,
  seed = false,
  dryRun = false,
  now = new Date(),
  loadCache = readPublicationCache,
} = {}) {
  const cache = await loadCache()
  if (!cache) throw new Error('The publication cache could not be read, so no social posts were created.')
  // The same selection as /publications/feed.xml, so X and the RSS feed agree on which papers.
  const items = selectFeedPublications(cache.publications || [], { now: new Date(now) })
  const provenance = cache.provenance || {}
  const records = await fetchSocialPostRecords(client, SOCIAL_NETWORK_X)

  const plan = planSocialPostSync({ items, records, seed })
  const summary = { mode: plan.mode, dryRun, feedItems: items.length, existingRecords: records.length }

  const toWrite = plan.mode === 'seed' ? plan.toSeed : plan.toCreate
  const researcherIds = Array.from(new Set(toWrite.flatMap((item) => getProvenanceIds(item.publication, provenance))))
  const researchersById = await fetchTeamResearchers(client, researcherIds)
  const status = plan.mode === 'seed' ? 'seeded' : 'available'
  const built = toWrite.map((item) => {
    const researchers = getProvenanceIds(item.publication, provenance).map((id) => researchersById.get(id)).filter(Boolean)
    return buildSocialPostRecord({
      item,
      network: SOCIAL_NETWORK_X,
      teamMembers: researchers.map((researcher) => researcher.name).filter(Boolean),
      researchers,
      status,
      now,
    })
  })

  if (!dryRun && built.length) {
    const store = createSanitySocialPostStore(writeClient)
    if (plan.mode === 'seed') await store.seed(built)
    else await store.createAvailable(built)
  }

  return {
    ...summary,
    seeded: plan.mode === 'seed' ? built.length : 0,
    created: plan.mode === 'create' ? built.length : 0,
    // The expected record list after this sync, used to preview the email on dry runs.
    records: [...records, ...built],
  }
}

// The paper's investigators who have a profile page. Records from before teamMemberIds
// was stored fall back to matching the recorded team member names.
function findSpotlightCandidates(post = {}, researchers = []) {
  const ids = Array.isArray(post.teamMemberIds) ? post.teamMemberIds.filter(Boolean) : []
  let candidates
  if (ids.length) {
    const byId = new Map(researchers.map((researcher) => [researcher._id, researcher]))
    candidates = ids.map((id) => byId.get(id)).filter(Boolean)
  } else {
    const names = (post.teamMembers || []).map((name) => cleanString(name).toLowerCase()).filter(Boolean)
    candidates = names.flatMap((name) => researchers.filter((researcher) => cleanString(researcher.name).toLowerCase() === name))
  }
  return Array.from(new Map(candidates.map((researcher) => [researcher._id, researcher])).values())
}

// Hosts that only work on the machine running the site. getSiteBaseUrl() falls back to
// http://localhost:3000 when SITE_URL is unset, and such a link must never reach a post.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '0.0.0.0'])

function isPublicHttpsUrl(value) {
  let url
  try {
    url = new URL(cleanString(value))
  } catch {
    return false
  }
  const host = url.hostname.toLowerCase()
  return url.protocol === 'https:' && !LOCAL_HOSTS.has(host) && !host.endsWith('.localhost') && !/^127\./.test(host)
}

// Chooses whose profile a draft links to (see chooseSpotlightResearcher) and builds the
// link, anchored to the paper. Regenerate keeps the profile already chosen while it is
// still one of the paper's investigators, unless the first author now gets the link.
// Returns { researcherId, name, slug, reason, link }, or null when no investigator on the
// paper has a profile or the site has no public https address, so the post links to the paper.
export async function resolveSocialPostSpotlight({
  client,
  post = {},
  regenerate = false,
  baseUrl,
  now = new Date(),
  random = Math.random,
} = {}) {
  if (!isPublicHttpsUrl(baseUrl)) return null
  const [researchers, records] = await Promise.all([
    client.fetch('*[_type == "researcher" && defined(slug.current) && !(_id in path("drafts.**"))] { _id, name, "slug": slug.current }'),
    fetchSocialPostRecords(client, post.network || SOCIAL_NETWORK_X),
  ])
  const withProfile = (researchers || []).filter((researcher) => researcher?._id && cleanString(researcher.slug))
  const candidates = findSpotlightCandidates(post, withProfile)

  const chosen = chooseSpotlightResearcher({
    candidates,
    firstAuthorId: post.firstAuthorId,
    recentSpotlights: collectRecentSpotlights({ records, researchers: withProfile, now, excludeId: post._id }),
    random,
  })
  // firstAuthorId can be filled in after the draft was made (for example by the migration),
  // so on Regenerate the first author still wins over the earlier pick.
  const keptSlug = regenerate && chosen?.reason !== 'first-author' ? cleanString(post.spotlightSlug).toLowerCase() : ''
  const kept = keptSlug ? candidates.find((researcher) => cleanString(researcher.slug).toLowerCase() === keptSlug) : null
  const choice = kept ? { researcher: kept, reason: cleanString(post.spotlightReason) } : chosen
  if (!choice) return null

  const slug = cleanString(choice.researcher.slug)
  const anchor = cleanString(post.paperAnchor) || publicationAnchorFromKey(post.guid)
  return {
    researcherId: choice.researcher._id,
    name: cleanString(choice.researcher.name),
    slug,
    reason: choice.reason,
    link: buildProfilePaperLink({ baseUrl, slug, anchor }),
  }
}
