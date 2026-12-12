import fs from 'fs/promises'
import path from 'path'
import { liveClient, writeClient } from './sanity.js'
import { isPublicationExcluded, normalizePublicationTypes } from './publicationExclusions.js'
import { getPublicationKey, mergePublications, normalizeDoi, normalizePublicationProvenance, toSanityPublicationKey, withPublicationKey } from './publicationIdentity.js'
import { toSanityBackfillFailures } from './doiBackfillHistory.js'

// Document ID for the singleton cache document
const CACHE_DOC_ID = 'pubmedCache'
const CACHE_DOC_TYPE = 'pubmedCache'

function resolveLocalCacheDir() {
  if (process.env.PUBMED_CACHE_DIR) return process.env.PUBMED_CACHE_DIR
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return path.join('/tmp', 'runtime')
  }
  return path.join(process.cwd(), 'runtime')
}

// Local file path (for backup and upload workflow)
const LOCAL_CACHE_PATH = path.join(resolveLocalCacheDir(), 'pubmed-cache.json')

// Lock timeout: if a refresh started more than 2 minutes ago, consider it stale
// This is slightly longer than Vercel's 60s timeout to allow for auto-recovery
const LOCK_TTL_MS = Number(process.env.PUBMED_CACHE_LOCK_TTL_MS || 2 * 60 * 1000)

// Cache staleness: 24 hours default
const DEFAULT_MAX_AGE_MS = Number(process.env.PUBMED_CACHE_MAX_AGE_MS || 24 * 60 * 60 * 1000)

async function ensureLocalDir() {
  const dir = path.dirname(LOCAL_CACHE_PATH)
  await fs.mkdir(dir, { recursive: true })
}

export async function writeLocalCache(payload) {
  try {
    await ensureLocalDir()
    const localPayload = {
      key: payload.key,
      generatedAt: payload.generatedAt || new Date().toISOString(),
      publications: payload.publications || [],
      provenance: payload.provenance || {},
      meta: payload.meta || {},
    }
    const tmpPath = `${LOCAL_CACHE_PATH}.tmp`
    await fs.writeFile(tmpPath, JSON.stringify(localPayload, null, 2), 'utf8')
    await fs.rename(tmpPath, LOCAL_CACHE_PATH)
    console.info('[pubmed] Cache written to local file', {
      path: LOCAL_CACHE_PATH,
      publications: (payload.publications || []).length,
    })
    return true
  } catch (err) {
    console.error('Failed to write local cache file', err)
    return false
  }
}

/**
 * Persist the DOI backfill negative cache on its own.
 *
 * The refresh can finish on any of three write paths (full replace, incremental patch,
 * or the no-changes path that only touches metadata), and a run whose only outcome is
 * "these DOIs still have no abstract" takes the last one. Patching the field directly
 * keeps the history durable without forcing a cache rewrite.
 */
export async function persistDoiBackfillFailures(entries = []) {
  try {
    await writeClient
      .patch(CACHE_DOC_ID)
      .set({ doiBackfillFailures: toSanityBackfillFailures(entries) })
      .commit()
    return true
  } catch (err) {
    console.warn('[pubmed] Failed to persist DOI backfill history', err?.message || err)
    return false
  }
}

export async function touchCacheMetadata({
  key,
  generatedAt,
  totalPublications,
  totalWithSummary,
  summaryModel
} = {}) {
  const lastRefreshedAt = generatedAt || new Date().toISOString()
  const patchData = {
    lastRefreshedAt,
    refreshInProgress: false,
    refreshStartedAt: null
  }

  if (typeof key !== 'undefined') patchData.cacheKey = key
  if (Number.isFinite(totalPublications)) patchData['stats.totalPublications'] = totalPublications
  if (Number.isFinite(totalWithSummary)) patchData['stats.totalWithSummary'] = totalWithSummary
  if (summaryModel) patchData['stats.lastSummaryModel'] = summaryModel

  try {
    await writeClient
      .patch(CACHE_DOC_ID)
      .setIfMissing({ stats: {} })
      .set(patchData)
      .commit()
    console.info('[pubmed] Cache metadata updated', { lastRefreshedAt })
    return true
  } catch (err) {
    console.warn('[pubmed] Failed to update cache metadata', err)
    return false
  }
}

/**
 * Check if the cache is stale based on lastRefreshedAt
 */
export function isCacheStale(cache, maxAgeMs = DEFAULT_MAX_AGE_MS) {
  if (!cache?.lastRefreshedAt) return true
  const ts = Date.parse(cache.lastRefreshedAt)
  if (Number.isNaN(ts)) return true
  return Date.now() - ts > maxAgeMs
}

const CACHE_QUERY = `*[_type == $type && _id == $id][0]`
const CACHE_PARAMS = { type: CACHE_DOC_TYPE, id: CACHE_DOC_ID }

// Both projections need source priority for duplicate DOIs, older identity and type
// fields, and the date fallbacks used when two papers tie in the home page ticker.
// The wildcard matches a word even in a long abstract, but skips blank text.
const DISPLAY_FIELDS = `
  publicationKey, pmid, doi, source, title, journal, year, month, pubDate, url, pubmedUrl,
  !defined(pmid) => { openAlexId, europePmcId },
  "publishedAt": coalesce(publishedAt, published_at),
  "publicationTypes": coalesce(publicationTypes, pubTypes, pubtype, publicationType),
  exclude,
  "hasGenuineAbstract": coalesce(abstractContentType, "") != "article_body" && abstract match "*"
`

// Some old summaries still contain a JSON classification. Only those can change
// the home page count, so don't download every plain-text summary for the ticker.
const HOMEPAGE_QUERY = `${CACHE_QUERY}{
  lastRefreshedAt, stats,
  provenance[]{ publicationKey, pmid, researcherIds },
  publications[]{
    ${DISPLAY_FIELDS},
    laySummary match "exclude" => { laySummary }
  }
}`

const DISPLAY_QUERY = `${CACHE_QUERY}{
  cacheKey, lastRefreshedAt, stats,
  provenance[]{ publicationKey, pmid, researcherIds },
  publications[]{
    ${DISPLAY_FIELDS},
    authors, laySummary, topics, studyDesign, methodologicalFocus
  }
}`

function normalizeSanityCacheDoc(doc, { displayOnly = false } = {}) {
  const rows = doc.publications || []
  const provenance = {}
  for (const entry of doc.provenance || []) {
    const key = entry.publicationKey || entry.pmid
    if (key) provenance[key] = entry.researcherIds || []
  }

  const publications = mergePublications(rows.map(p => {
    const publicationTypes = normalizePublicationTypes(p.publicationTypes || p.pubTypes || p.pubtype)
    const record = {
      ...p,
      publishedAt: p.publishedAt || null,
      url: p.url || p.pubmedUrl || '',
      publicationTypes,
    }
    if (displayOnly) return record
    return withPublicationKey({
      ...record,
      topics: p.topics || [],
      studyDesign: p.studyDesign || [],
      methodologicalFocus: p.methodologicalFocus || [],
      lastSeenAt: p.lastSeenAt || null,
      missingRuns: Number(p.missingRuns) || 0,
      exclude: isPublicationExcluded(record),
    })
  }))

  const meta = {
    cachePath: 'sanity:pubmedCache',
    summaries: {
      totalWithSummary: doc.stats?.totalWithSummary || 0,
      model: doc.stats?.lastSummaryModel || null,
    },
    counts: { combined: doc.stats?.totalPublications || 0 },
  }

  if (displayOnly) {
    // A lower-priority duplicate can supply a genuine abstract. Decide whether a
    // Comment is correspondence only after merging, preserving explicit exclusions.
    for (const publication of publications) publication.exclude = isPublicationExcluded(publication)
  } else {
    meta.identityMigrationNeeded = publications.length !== rows.length ||
      rows.some(p => p.publicationKey !== getPublicationKey(p) || (p.doi || '') !== normalizeDoi(p.doi))
    meta.doiBackfillFailures = (doc.doiBackfillFailures || []).map((entry) => ({
      doi: entry?.doi || null,
      lastAttemptedAt: entry?.lastAttemptedAt || null,
      attempts: Number(entry?.attempts) || 1,
    }))
  }

  return {
    key: doc.cacheKey,
    generatedAt: doc.lastRefreshedAt,
    publications,
    provenance: normalizePublicationProvenance(rows, provenance),
    meta,
  }
}

/** Full cache for refresh and maintenance, including text and DOI backfill history. */
export async function readCache() {
  try {
    const doc = await liveClient.fetch(CACHE_QUERY, CACHE_PARAMS)
    return doc ? normalizeSanityCacheDoc(doc) : null
  } catch (err) {
    console.error('Failed to read PubMed cache from Sanity', err)
    return null
  }
}

// Let failed reads abort ISR so a transient error cannot replace a working page
// with an empty list. Only a missing singleton means the first refresh is pending.
async function readProjectedCache(query) {
  const doc = await liveClient.fetch(query, CACHE_PARAMS)
  if (doc === null) return null
  if (!Array.isArray(doc?.publications)) throw new Error('Invalid PubMed cache: expected publications')
  return normalizeSanityCacheDoc(doc, { displayOnly: true })
}

export function readDisplayCache() {
  return readProjectedCache(DISPLAY_QUERY)
}

export function readHomepagePublicationsCache() {
  return readProjectedCache(HOMEPAGE_QUERY)
}

/**
 * Convert a publication to Sanity format
 */
function toSanityPublication(pub, idx = 0) {
  const normalized = withPublicationKey(pub)
  const publicationTypes = normalizePublicationTypes(pub.publicationTypes || pub.pubTypes || pub.pubtype)
  return {
    _key: toSanityPublicationKey(normalized, `pub-${idx}`),
    publicationKey: normalized.publicationKey,
    pmid: normalized.pmid || null,
    title: normalized.title,
    publishedAt: normalized.publishedAt || null,
    authors: normalized.authors || [],
    journal: normalized.journal,
    year: normalized.year,
    month: normalized.month,
    abstract: normalized.abstract,
    abstractContentType: normalized.abstractContentType || null,
    abstractSource: normalized.abstractSource || null,
    doi: normalized.doi,
    source: normalized.source || null,
    sources: normalized.sources || [],
    openAlexId: normalized.openAlexId || null,
    europePmcId: normalized.europePmcId || null,
    publicationTypes,
    url: normalized.url || normalized.pubmedUrl || null,
    pubmedUrl: normalized.pubmedUrl || (normalized.source === 'pubmed' && normalized.pmid ? normalized.url : null) || null,
    laySummary: normalized.laySummary || null,
    topics: normalized.topics || [],
    studyDesign: normalized.studyDesign || [],
    methodologicalFocus: normalized.methodologicalFocus || [],
    // Retention bookkeeping: when the record was last returned by discovery, and how many
    // consecutive clean runs have missed it. See lib/publicationRetention.js.
    lastSeenAt: normalized.lastSeenAt || null,
    missingRuns: Number(normalized.missingRuns) || 0,
    exclude: isPublicationExcluded({ ...normalized, publicationTypes })
  }
}

/**
 * Write the cache to both local file AND Sanity
 * Local file is used for backup and the upload workflow
 * Sanity is the primary storage for Vercel deployment
 */
export async function writeCache(payload) {
  // 1. Write to local file first (always works, no network needed)
  await writeLocalCache(payload)

  // 2. Write to Sanity
  try {
    // Convert provenance object to array format for Sanity
    const publicationsByKey = new Map((payload.publications || []).map((pub) => [getPublicationKey(pub), pub]))
    const provenanceArray = Object.entries(payload.provenance || {}).map(([publicationKey, ids]) => ({
      _key: toSanityPublicationKey({ publicationKey }),
      publicationKey,
      pmid: publicationsByKey.get(publicationKey)?.pmid || null,
      researcherIds: Array.isArray(ids) ? ids : Array.from(ids || []),
    }))

    // Convert publications to Sanity format (add _key for array items)
    const publications = (payload.publications || []).map((pub, idx) => toSanityPublication(pub, idx))

    const totalWithSummary = publications.filter(p => p.laySummary).length

    const doc = {
      _id: CACHE_DOC_ID,
      _type: CACHE_DOC_TYPE,
      cacheKey: payload.key,
      lastRefreshedAt: payload.generatedAt || new Date().toISOString(),
      refreshInProgress: false,
      refreshStartedAt: null,
      publications,
      provenance: provenanceArray,
      // createOrReplace drops any field missing from this object, so the backfill
      // history has to be carried through the full write as well.
      doiBackfillFailures: toSanityBackfillFailures(payload.meta?.doiBackfillFailures),
      stats: {
        totalPublications: publications.length,
        totalWithSummary,
        lastSummaryModel: payload.meta?.summaries?.model || null,
      },
    }

    await writeClient.createOrReplace(doc)
    console.info('[pubmed] Cache written to Sanity (full)', {
      publications: publications.length,
      withSummary: totalWithSummary,
    })
  } catch (err) {
    console.error('Failed to write PubMed cache to Sanity', err)
    throw err
  }
}

/**
 * Incrementally update the cache - only add new publications and update changed ones
 * Much faster than writeCache for small changes
 *
 * Pass `key` so the stored cacheKey stays in sync with the current researcher/query
 * configuration. Skipping this lets the app's computed key drift away from the stored
 * one, which in turn would make user-facing pages think the cache is stale and fall
 * back to slow (or failing) refresh paths during rendering.
 */
export async function writeCacheIncremental({
  newPublications = [],
  updatedPublications = [],
  provenance = {},
  meta = {},
  key
}) {
  const startTime = Date.now()

  // Skip if nothing to update
  if (newPublications.length === 0 && updatedPublications.length === 0) {
    console.info('[pubmed] Incremental update skipped - nothing to update')
    return
  }

  try {
    // First, ensure the document exists
    const existing = await liveClient.fetch(
      `*[_type == $type && _id == $id][0]{ _id }`,
      { type: CACHE_DOC_TYPE, id: CACHE_DOC_ID }
    )

    if (!existing) {
      // Document doesn't exist, fall back to full write
      console.info('[pubmed] Cache document not found, creating new')
      const allPubs = [...newPublications, ...updatedPublications]
      await writeCache({
        key: key || meta.key,
        generatedAt: new Date().toISOString(),
        publications: allPubs,
        provenance,
        meta
      })
      return
    }

    // Build the patch operations
    let patch = writeClient.patch(CACHE_DOC_ID)

    // Add new publications to the array
    if (newPublications.length > 0) {
      const newItems = newPublications.map((pub, idx) => toSanityPublication(pub, idx))
      // Use append to add to the end of the publications array
      patch = patch.setIfMissing({ publications: [] })
      patch = patch.append('publications', newItems)
      console.info('[pubmed] Appending new publications', { count: newItems.length })
    }

    // Update existing publications (those with new summaries)
    // Sanity doesn't support updating array items by _key in a single patch,
    // so we need to use insert with position or unset+append
    // For simplicity, we'll update the stats and timestamp, and handle individual updates separately
    if (updatedPublications.length > 0) {
      // For updated publications, we need to find and replace them by _key
      // This requires multiple operations, so we'll batch them
      for (const pub of updatedPublications) {
        const sanityPub = toSanityPublication(pub)
        // Use the special array syntax to update by _key
        patch = patch.set({
          [`publications[_key=="${sanityPub._key}"]`]: sanityPub
        })
      }
      console.info('[pubmed] Updating existing publications', { count: updatedPublications.length })
    }

    // Update provenance for new publications
    if (newPublications.length > 0 && Object.keys(provenance).length > 0) {
      const newProvenanceEntries = newPublications
        .map((pub) => ({ pub, publicationKey: getPublicationKey(pub) }))
        .filter(({ publicationKey }) => publicationKey && provenance[publicationKey])
        .map(({ pub, publicationKey }) => ({
          _key: toSanityPublicationKey({ publicationKey }),
          publicationKey,
          pmid: pub.pmid || null,
          researcherIds: Array.isArray(provenance[publicationKey])
            ? provenance[publicationKey]
            : Array.from(provenance[publicationKey] || []),
        }))
      if (newProvenanceEntries.length > 0) {
        patch = patch.setIfMissing({ provenance: [] })
        patch = patch.append('provenance', newProvenanceEntries)
      }
    }

    const finalSet = {
      lastRefreshedAt: new Date().toISOString(),
      refreshInProgress: false,
      refreshStartedAt: null,
    }
    if (typeof key === 'string' && key.length > 0) {
      finalSet.cacheKey = key
    }
    patch = patch.set(finalSet)

    // Commit all changes in one operation
    await patch.commit()

    const counts = await liveClient.fetch(
      `*[_type == $type && _id == $id][0]{
        "totalPublications": count(publications),
        "totalWithSummary": count(publications[defined(laySummary) && laySummary != ""])
      }`,
      { type: CACHE_DOC_TYPE, id: CACHE_DOC_ID }
    )

    const statsPatch = {
      'stats.totalPublications': counts?.totalPublications || 0,
      'stats.totalWithSummary': counts?.totalWithSummary || 0,
    }
    if (meta?.summaries?.model) {
      statsPatch['stats.lastSummaryModel'] = meta.summaries.model
    }

    // Update stats in a separate patch using exact totals from the saved document.
    await writeClient
      .patch(CACHE_DOC_ID)
      .setIfMissing({ stats: {} })
      .set(statsPatch)
      .commit()

    const duration = Date.now() - startTime
    console.info('[pubmed] Cache updated incrementally', {
      newPublications: newPublications.length,
      updatedPublications: updatedPublications.length,
      durationMs: duration
    })

  } catch (err) {
    console.error('Failed to write incremental cache to Sanity', err)
    // Fall back to full write on error
    console.info('[pubmed] Falling back to full cache write')
    const allPubs = [...newPublications, ...updatedPublications]
    if (allPubs.length > 0) {
      throw err // Re-throw if we have data to write but can't
    }
  }
}

/**
 * Get current lock info
 */
export async function getLockInfo() {
  try {
    const doc = await liveClient.fetch(
      `*[_type == $type && _id == $id][0]{ refreshInProgress, refreshStartedAt }`,
      { type: CACHE_DOC_TYPE, id: CACHE_DOC_ID }
    )
    return doc || null
  } catch (err) {
    return null
  }
}

/**
 * Check if a refresh is currently in progress (and not timed out)
 */
async function isLocked() {
  const lock = await getLockInfo()
  if (!lock?.refreshInProgress) return false

  // Check if the lock has timed out
  if (lock.refreshStartedAt) {
    const startedAt = Date.parse(lock.refreshStartedAt)
    if (!Number.isNaN(startedAt) && Date.now() - startedAt > LOCK_TTL_MS) {
      // Lock has timed out, clear it
      await clearLock()
      return false
    }
  }
  return true
}

/**
 * Acquire the lock
 */
async function acquireLock() {
  const startedAtIso = new Date().toISOString()
  // Best-effort CAS-style lock acquisition to avoid concurrent refreshes.
  // We rely on _rev and ifRevisionId to make the "set refreshInProgress" step atomic.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const doc = await liveClient.fetch(
        `*[_type == $type && _id == $id][0]{ _rev, refreshInProgress, refreshStartedAt }`,
        { type: CACHE_DOC_TYPE, id: CACHE_DOC_ID }
      )

      // If currently locked and not stale, do not acquire.
      if (doc?.refreshInProgress) {
        if (doc.refreshStartedAt) {
          const ts = Date.parse(doc.refreshStartedAt)
          if (!Number.isNaN(ts) && Date.now() - ts > LOCK_TTL_MS) {
            await clearLock()
          } else {
            return false
          }
        } else {
          return false
        }
      }

      // If doc doesn't exist, try to create it in locked state.
      if (!doc?._rev) {
        try {
          await writeClient.create({
            _id: CACHE_DOC_ID,
            _type: CACHE_DOC_TYPE,
            cacheKey: null,
            lastRefreshedAt: null,
            refreshInProgress: true,
            refreshStartedAt: startedAtIso,
            publications: [],
            provenance: [],
            stats: { totalPublications: 0, totalWithSummary: 0 },
          })
          return true
        } catch {
          // Someone else created it; retry.
          continue
        }
      }

      // Attempt atomic patch based on _rev.
      try {
        await writeClient
          .patch(CACHE_DOC_ID)
          .ifRevisionId(doc._rev)
          .set({
            refreshInProgress: true,
            refreshStartedAt: startedAtIso,
          })
          .commit()
        return true
      } catch {
        // Revision conflict / race; retry.
        continue
      }
    } catch {
      // Transient read/write error; retry a couple times.
      continue
    }
  }
  return false
}

/**
 * Clear the lock
 */
export async function clearLock() {
  try {
    await writeClient
      .patch(CACHE_DOC_ID)
      .set({
        refreshInProgress: false,
        refreshStartedAt: null,
      })
      .commit()
  } catch (err) {
    // Ignore errors if document doesn't exist
    if (!err.message?.includes('not found')) {
      console.error('Failed to clear lock', err)
    }
  }
}

/**
 * Request cancellation of an ongoing refresh
 */
export async function requestCancel() {
  // For Sanity-based implementation, we'll use a simple approach:
  // Just clear the lock. The refresh process should check the lock status
  // periodically and stop if the lock is cleared.
  await clearLock()
}

/**
 * Check if cancellation has been requested
 * In Sanity mode, we check if the lock was cleared while we were running
 */
export async function isCancelRequested() {
  const lock = await getLockInfo()
  // If lock is not set but we're supposed to be running, we were cancelled
  return lock?.refreshInProgress === false
}

/**
 * Clear any cancel request (no-op in Sanity mode, handled by clearLock)
 */
export async function clearCancelRequest() {
  // No-op - cancel is handled by clearing the lock
}

/**
 * Execute an action with the cache lock
 */
export async function withCacheLock(action) {
  // Check if already locked
  if (await isLocked()) {
    throw new Error('PubMed cache refresh already in progress')
  }

  // Acquire the lock
  const acquired = await acquireLock()
  if (!acquired) {
    throw new Error('Failed to acquire PubMed cache lock')
  }

  try {
    const result = await action()
    await clearLock()
    return result
  } catch (err) {
    await clearLock()
    throw err
  }
}

/**
 * Get existing summaries map (PMID -> laySummary) from current cache
 * Used for incremental updates
 */
export async function getExistingSummaries() {
  try {
    const doc = await liveClient.fetch(
      `*[_type == $type && _id == $id][0].publications[]{ publicationKey, pmid, doi, title, abstract, abstractContentType, abstractSource, laySummary, topics, studyDesign, methodologicalFocus, publicationTypes, exclude }`,
      { type: CACHE_DOC_TYPE, id: CACHE_DOC_ID }
    )
    if (!doc) return new Map()

    const map = new Map()
    for (const pub of doc) {
      const publicationKey = getPublicationKey(pub)
      if (publicationKey) {
        const publicationTypes = normalizePublicationTypes(pub.publicationTypes)
        map.set(publicationKey, {
          abstract: pub.abstract || null,
          abstractContentType: pub.abstractContentType || null,
          abstractSource: pub.abstractSource || null,
          laySummary: pub.laySummary || null,
          topics: pub.topics || [],
          studyDesign: pub.studyDesign || [],
          methodologicalFocus: pub.methodologicalFocus || [],
          publicationTypes,
          exclude: isPublicationExcluded({ ...pub, publicationTypes })
        })
      }
    }
    return map
  } catch (err) {
    console.error('Failed to get existing summaries', err)
    return new Map()
  }
}

// Export local cache path for file operations
export const CACHE_PATH = LOCAL_CACHE_PATH

// Friendly identifier for display in metadata (not environment-specific)
export const CACHE_PATH_DISPLAY = 'runtime/pubmed-cache.json + sanity:pubmedCache'
