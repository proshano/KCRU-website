import { liveClient } from './sanity.js'
import { isCacheStale, readDisplayCache, readHomepagePublicationsCache } from './pubmedCache.js'
import { normalizePublicationSummaryPayload } from './publicationSummaryNormalizer.js'
import {
  applyPublicationClassificationOverlay,
  buildClassificationMap,
  classificationLookupParams,
  lookupClassification,
} from './publicationClassificationOverlay.js'
import { isPublicationExcluded, normalizePublicationTypes } from './publicationExclusions.js'
import { withPublicationKey } from './publicationIdentity.js'
import { comparePublicationsByDisplayDate } from './publicationUtils.js'

const DEFAULT_PUBLICATIONS_SINCE_YEAR = 2022
const CONFIGURED_PUBLICATIONS_SINCE_YEAR = (() => {
  const raw = process.env.PUBLICATIONS_SINCE_YEAR
  if (!raw) return null
  const n = Number(raw)
  return Number.isFinite(n) && n > 0 ? n : null
})()
const CONFIGURED_PUBLICATIONS_SINCE_YEARS_BACK = (() => {
  // Optional rolling window (whole calendar years) if explicitly configured.
  const raw = process.env.PUBLICATIONS_SINCE_YEARS_BACK
  if (!raw) return null
  const n = Number(raw)
  return Number.isFinite(n) && n >= 0 ? n : null
})()

export function getPublicationsSinceYear(now = new Date()) {
  if (CONFIGURED_PUBLICATIONS_SINCE_YEAR !== null) return CONFIGURED_PUBLICATIONS_SINCE_YEAR
  if (CONFIGURED_PUBLICATIONS_SINCE_YEARS_BACK !== null) {
    return now.getFullYear() - CONFIGURED_PUBLICATIONS_SINCE_YEARS_BACK
  }
  return DEFAULT_PUBLICATIONS_SINCE_YEAR
}

// A stored document replaces the cached classification, even if an older
// document omitted an empty tag list or its false exclusion flag.
function storedClassifications(docs) {
  return buildClassificationMap(docs, doc => ({
    topics: doc.topics || [],
    studyDesign: doc.studyDesign || [],
    methodologicalFocus: doc.methodologicalFocus || [],
    exclude: Boolean(doc.exclude),
  }))
}

// The reclassification workflow revalidates pages immediately after a write.
// Reading through the CDN here could pin yesterday's tags until the next rebuild.
export async function fetchClassifications(publications = []) {
  const { pmids, keys } = classificationLookupParams(publications)
  if (!pmids.length && !keys.length) return new Map()
  const docs = await liveClient.fetch(
    `*[_type == "pubmedClassification" && (pmid in $pmids || publicationKey in $keys)]{
      pmid,
      publicationKey,
      topics,
      studyDesign,
      methodologicalFocus,
      exclude
    }`,
    { pmids, keys }
  )
  return storedClassifications(docs)
}

// Page renders can fetch the whole index while the cache is still loading. The
// ticker needs both true and false, since false can restore a previously hidden paper.
export async function fetchAllClassifications({ excludeOnly = false } = {}) {
  const docs = excludeOnly
    ? await liveClient.fetch(`*[_type == "pubmedClassification"]{ pmid, publicationKey, exclude }`)
    : await liveClient.fetch(
      `*[_type == "pubmedClassification"]{ pmid, publicationKey, topics, studyDesign, methodologicalFocus, exclude }`
    )
  return storedClassifications(docs)
}

function overlayClassifications(publications, classifications) {
  if (!classifications.size) return publications
  return publications.map(pub => applyPublicationClassificationOverlay(pub, lookupClassification(classifications, pub)))
}

export async function mergeWithClassifications(publications = []) {
  return overlayClassifications(publications, await fetchClassifications(publications))
}

function hasItems(value) {
  return Array.isArray(value) && value.length > 0
}

export function resolveClassificationTags(pub, fallback) {
  return {
    topics: hasItems(pub?.topics) ? pub.topics : fallback.topics || [],
    studyDesign: hasItems(pub?.studyDesign) ? pub.studyDesign : fallback.studyDesign || [],
    methodologicalFocus: hasItems(pub?.methodologicalFocus) ? pub.methodologicalFocus : fallback.methodologicalFocus || [],
  }
}

export function normalizePublicationRecord(pub) {
  const payload = normalizePublicationSummaryPayload(pub?.title, pub?.laySummary)
  const publicationTypes = normalizePublicationTypes(
    pub?.publicationTypes ||
    pub?.pubTypes ||
    pub?.pubtype ||
    pub?.publicationType
  )
  const normalized = {
    ...pub,
    publicationTypes,
    laySummary: payload.summary || null,
    ...resolveClassificationTags(pub, payload),
    exclude: pub?.exclude === true || payload.exclude === true,
  }

  return withPublicationKey({
    ...normalized,
    exclude: isPublicationExcluded(normalized),
  })
}

export function buildDisplay(publications) {
  const displayPublications = publications.map(normalizePublicationRecord)

  // Sort by newest first
  displayPublications.sort(comparePublicationsByDisplayDate)

  // Group by year
  const byYear = displayPublications.reduce((acc, pub) => {
    const year = pub.year || 'Unknown'
    if (!acc[year]) acc[year] = []
    acc[year].push(pub)
    return acc
  }, {})

  const years = Object.keys(byYear).sort((a, b) => b - a)
  const knownYears = years.filter(year => year !== 'Unknown')
  const stats = {
    totalPublications: displayPublications.length,
    yearsSpan: knownYears.length ? `${knownYears.at(-1)}-${knownYears[0]}` : null,
  }

  return {
    publications: displayPublications,
    byYear,
    stats,
    years,
  }
}

// A missing singleton is normal before the first refresh. Let transport errors
// reject the render so ISR keeps serving the last successful page.
async function loadPublications({ homepage = false } = {}) {
  const [cached, classifications] = await Promise.all([
    homepage ? readHomepagePublicationsCache() : readDisplayCache(),
    fetchAllClassifications({ excludeOnly: homepage }),
  ])
  if (!cached) {
    return {
      publications: [],
      provenance: {},
      meta: { generatedAt: null, stale: true, awaitingRefresh: true },
    }
  }
  return {
    publications: overlayClassifications(cached.publications, classifications),
    provenance: cached.provenance,
    meta: {
      ...cached.meta,
      generatedAt: cached.generatedAt,
      stale: isCacheStale({ lastRefreshedAt: cached.generatedAt }),
    },
  }
}

async function loadFullDisplay() {
  const { publications, provenance, meta } = await loadPublications()
  return { ...buildDisplay(publications), provenance, meta }
}

// A build worker renders many profiles from one snapshot. At runtime every ISR
// rebuild needs a fresh read, including the first request after reclassification.
let buildDisplayPromise
export function getCachedPublicationsDisplay() {
  if (process.env.NEXT_PHASE !== 'phase-production-build') return loadFullDisplay()
  buildDisplayPromise ??= loadFullDisplay().catch(error => {
    buildDisplayPromise = undefined
    throw error
  })
  return buildDisplayPromise
}

export async function getHomepagePublicationsDisplay() {
  const { publications, provenance, meta } = await loadPublications({ homepage: true })
  // Match the browser's order of operations. Same-day ties use PMID only when
  // both papers have one, so filtering first can change the ticker order.
  const visible = publications.sort(comparePublicationsByDisplayDate).filter(pub => {
    // The homepage projection only keeps legacy summaries that may embed an exclusion.
    return !isPublicationExcluded(pub.laySummary ? normalizePublicationRecord(pub) : pub)
  })
  return { publications: visible, provenance, meta }
}
