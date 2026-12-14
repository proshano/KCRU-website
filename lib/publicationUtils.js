import { getProvenanceIds, getPublicationKey } from './publicationIdentity.js'

const MONTH_LOOKUP = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
}

function parseMonth(value) {
  if (!value) return null
  if (typeof value === 'number' && Number.isFinite(value)) return value
  const text = String(value).trim().toLowerCase()
  if (!text) return null
  if (/^\d{1,2}$/.test(text)) {
    const num = Number(text)
    return Number.isFinite(num) ? num : null
  }
  return MONTH_LOOKUP[text] || null
}

function getLastDayOfMonth(year, month) {
  if (!year || !month) return 1
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

export function getPublicationDate(pub) {
  if (!pub) return null
  const publishedAt = pub.publishedAt || pub.published_at
  if (publishedAt) {
    const parsed = new Date(publishedAt)
    if (!Number.isNaN(parsed.getTime())) return parsed
  }

  const year = Number(pub.year)
  if (!Number.isFinite(year) || year <= 0) return null
  let month = parseMonth(pub.month)
  let day = 1

  if (!month && pub.pubDate) {
    const match = String(pub.pubDate).match(/\b([A-Za-z]{3,9})\b/)
    if (match) month = parseMonth(match[1])
  }

  if (pub.pubDate) {
    const dayMatch = String(pub.pubDate).match(/\b([A-Za-z]{3,9})\b\s+(\d{1,2})(?:\s*-\s*(\d{1,2}))?/)
    if (dayMatch) {
      const parsedMonth = parseMonth(dayMatch[1])
      if (parsedMonth) month = parsedMonth
      day = Number(dayMatch[3] || dayMatch[2])
    } else if (month) {
      day = getLastDayOfMonth(year, month)
    }
  } else if (month) {
    day = getLastDayOfMonth(year, month)
  }

  const monthIndex = Number.isFinite(month) && month >= 1 && month <= 12 ? month - 1 : 0
  const maxDay = getLastDayOfMonth(year, monthIndex + 1)
  const safeDay = Math.min(Number.isFinite(day) ? day : 1, maxDay)
  return new Date(Date.UTC(year, monthIndex, safeDay))
}

export function comparePublicationsByDisplayDate(a, b) {
  const dateA = getPublicationDate(a)
  const dateB = getPublicationDate(b)
  const timeA = dateA ? dateA.getTime() : Number.NEGATIVE_INFINITY
  const timeB = dateB ? dateB.getTime() : Number.NEGATIVE_INFINITY
  const dateDiff = timeB - timeA
  if (dateDiff !== 0) return dateDiff

  const pmidA = Number.parseInt(a?.pmid, 10)
  const pmidB = Number.parseInt(b?.pmid, 10)
  if (!Number.isNaN(pmidA) && !Number.isNaN(pmidB) && pmidA !== pmidB) {
    return pmidB - pmidA
  }

  return String(a?.title || '').localeCompare(String(b?.title || ''))
}

const researcherIndexCache = new WeakMap()

function getResearcherIndex(researchers) {
  let indexById = researcherIndexCache.get(researchers)
  if (!indexById) {
    indexById = new Map()
    for (let index = 0; index < researchers.length; index += 1) {
      const researcher = researchers[index]
      if (researcher?._id && !indexById.has(researcher._id)) {
        indexById.set(researcher._id, { researcher, index })
      }
    }
    researcherIndexCache.set(researchers, indexById)
  }
  return indexById
}

export function findResearchersForPublication(pub, researchers = [], provenance = {}) {
  if (!Array.isArray(researchers) || !researchers.length) return []
  const fromProvenance = getProvenanceIds(pub, provenance)

  const matches = []

  if (Array.isArray(fromProvenance) && fromProvenance.length > 0) {
    const indexById = getResearcherIndex(researchers)
    const matchedEntries = []
    const seen = new Set()
    for (const id of fromProvenance) {
      if (seen.has(id)) continue
      seen.add(id)
      const entry = indexById.get(id)
      if (entry) matchedEntries.push(entry)
    }
    if (matchedEntries.length > 1) {
      matchedEntries.sort((a, b) => a.index - b.index)
    }
    for (const entry of matchedEntries) {
      matches.push(entry.researcher)
    }
  }

  if (matches.length === 0 && pub?.authors?.length) {
    const authors = pub.authors.map((author) => author.toLowerCase())
    for (const researcher of researchers) {
      if (!researcher.name) continue
      const name = researcher.name.toLowerCase()
      const last = name.split(' ').slice(-1)[0]
      if (authors.some((author) => author.includes(name) || author.includes(last))) {
        matches.push(researcher)
      }
    }
  }

  return matches
}

// Link directly to the paper from both the home page and publication lists.
export function getPublicationHref({ url, pmid, doi }) {
  if (url) return url
  if (pmid) return `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`
  if (doi) return `https://doi.org/${doi}`
  return undefined
}

// The server sorts the papers first. Only the year and the fields the browser
// displays, links or filters on need to travel with each paper.
export const PUBLICATION_BROWSER_FIELDS = Object.freeze([
  'pmid',
  'doi',
  'title',
  'authors',
  'journal',
  'year',
  'url',
  'laySummary',
  'topics',
  'studyDesign',
  'methodologicalFocus',
])

export function toPublicationBrowserRecord(publication) {
  const record = {}
  for (const field of PUBLICATION_BROWSER_FIELDS) {
    const value = publication?.[field]
    if (value !== undefined && value !== null) record[field] = value
  }
  // DOI and PMID already identify most papers. Preserve the fallback key for
  // records known only by another source, such as OpenAlex.
  if (!getPublicationKey(record)) {
    const key = getPublicationKey(publication || {})
    if (key) record.publicationKey = key
  }
  return record
}

// Keep the latest papers instant. A profile often has just a few papers per year,
// in which case sending them inline is cheaper than fetching the team's whole year.
const INLINE_PAPERS_PER_YEAR = 20

export function buildPublicationBrowserRecords(publications) {
  const counts = new Map()
  let newestYear = 0
  for (const { year } of publications) {
    counts.set(String(year), (counts.get(String(year)) || 0) + 1)
    if (Number(year) > newestYear) newestYear = Number(year)
  }

  return publications.map(pub => {
    const record = toPublicationBrowserRecord(pub)
    const year = String(pub.year)
    if (/^\d{4}$/.test(year) && Number(year) < newestYear && counts.get(year) > INLINE_PAPERS_PER_YEAR) {
      // Titles and links stay available even if the request for this year fails.
      delete record.authors
      delete record.laySummary
      record.deferred = true
    }
    return record
  })
}

// The provenance entries getProvenanceIds() can reach for these publications: the
// publication key, plus the bare PMID that older caches used as the key.
export function pickProvenanceForPublications(publications = [], provenance = {}) {
  const picked = {}
  for (const publication of publications) {
    const key = getPublicationKey(publication)
    if (key && provenance[key]) picked[key] = provenance[key]
    const pmid = String(publication?.pmid || '').trim()
    if (pmid && provenance[pmid]) picked[pmid] = provenance[pmid]
  }
  return picked
}
