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

// What the publications browser (app/publications/PublicationsBrowser.js) renders,
// links, sorts by or filters on. A cached publication also carries its abstract,
// attribution evidence and source bookkeeping; those stay on the server, because a
// client component's props are serialized into the page once per publication.
export const PUBLICATION_BROWSER_FIELDS = Object.freeze([
  'publicationKey',
  'pmid',
  'doi',
  'title',
  'authors',
  'journal',
  'year',
  'month',
  'pubDate',
  'publishedAt',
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
  return record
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
