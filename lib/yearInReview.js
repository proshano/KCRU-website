import { getProvenanceIds } from './publicationIdentity.js'

// The counts behind the holiday letter at `/year-in-review`: papers, journals, and who
// published with whom over a span of years. Everything here is computed from the list the
// publications page shows, so this module stays free of Sanity and browser-safe.

// Conference abstracts reach the publication list through Crossref and OpenAlex typed as
// journal articles. PubMed does not index them, so a record with a PMID is always a paper.
const CONFERENCE_DOI_PATTERNS = [
  // Kidney Week supplements (10.1681/asn.20233411s1667b, 10.1681/asn.2024tfptggm0). An
  // article in the same journal has digits only after the year (10.1681/asn.2022010050).
  /^10\.1681\/asn\.20\d{2}(?=[0-9a-z]*[a-z])[0-9a-z]+$/,
  // ERA congress supplements of Nephrology Dialysis Transplantation
  // (10.1093/ndt/gfae069.1515, 10.1093/ndt/gfad063c_3815); an article is 10.1093/ndt/gfac191.
  /^10\.1093\/ndt\/gf[a-z]{2}\d{3}[a-z]?[._]\d+$/,
  // Proceedings of the International Population Data Linkage Conference 2024, published as
  // volume 9, issue 5 of the International Journal of Population Data Science.
  /^10\.23889\/ijpds\.v9i5\./,
]

// A program number at the start of the title ("#3815 …", "WCN26-3193 …", "MO645: …",
// "P541: …", "PD31-05 …", "280.2: …") or in brackets at its end ("… (P14-9.008)", the
// American Academy of Neurology meeting supplement).
const CONFERENCE_TITLE_PATTERNS = [
  /^(?:#\d+\s|WCN\d{2}-\d+\s|[A-Z]{1,3}\d{1,4}:\s|[A-Z]{1,3}\d{1,4}-\d{1,4}\s|\d{1,4}\.\d{1,3}:\s)/,
  /\([A-Z]{1,3}\d{1,3}(?:-\d{1,3})?\.\d{3}\)\.?$/,
]

function hasPmid(publication) {
  return Boolean(String(publication?.pmid || '').trim())
}

function cleanDoi(publication) {
  return String(publication?.doi || '').trim().toLowerCase()
}

export function isConferenceAbstract(publication = {}) {
  if (hasPmid(publication)) return false
  const doi = cleanDoi(publication)
  if (doi && CONFERENCE_DOI_PATTERNS.some((pattern) => pattern.test(doi))) return true
  const title = String(publication?.title || '').trim()
  return CONFERENCE_TITLE_PATTERNS.some((pattern) => pattern.test(title))
}

// A title without a bracketed note at its end, case, accents and punctuation.
function titleKey(title) {
  return String(title || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s*\([^)]*\)\s*\.?\s*$/, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

const REPEAT_TITLE_MIN_LENGTH = 30

/**
 * Records that repeat a paper already in the list, so they are neither a paper nor an
 * abstract: a translation published under the original DOI plus "-f" (CMAJ's French
 * editions), or a record PubMed does not index whose title matches a paper it does (a
 * journal's cover notice for an article, "… (Adv. Healthcare Mater. 6/2025)"). Needs the
 * whole list, because the original can sit in another year.
 */
export function findRepeatedRecords(publications = []) {
  const dois = new Set()
  const indexedTitles = new Set()
  for (const publication of publications || []) {
    const doi = cleanDoi(publication)
    if (doi) dois.add(doi)
    if (hasPmid(publication)) indexedTitles.add(titleKey(publication.title))
  }
  const repeats = new Set()
  for (const publication of publications || []) {
    if (hasPmid(publication) || isConferenceAbstract(publication)) continue
    const translationOf = /^(.+)-f$/.exec(cleanDoi(publication))?.[1]
    const title = titleKey(publication.title)
    if ((translationOf && dois.has(translationOf)) || (title.length >= REPEAT_TITLE_MIN_LENGTH && indexedTitles.has(title))) {
      repeats.add(publication)
    }
  }
  return repeats
}

const JOURNAL_STOP_WORDS = new Set(['of', 'the', 'and', 'in', 'for', 'on', 'a', 'an'])

function journalTokens(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token && !JOURNAL_STOP_WORDS.has(token))
}

function sameJournalTokens(a, b) {
  if (!a.length || a.length !== b.length) return false
  // One word alone must match exactly, so "Kidney" never absorbs "Kidney360".
  if (a.length === 1) return a[0] === b[0]
  return a.every((token, index) => token.startsWith(b[index]) || b[index].startsWith(token))
}

/** PubMed gives a journal's abbreviation ("J Am Soc Nephrol") and Crossref or OpenAlex its
 *  full name ("Journal of the American Society of Nephrology"). Two names are the same
 *  journal when, without filler words, each word of one abbreviates the matching word of
 *  the other. */
export function isSameJournal(a, b) {
  return sameJournalTokens(journalTokens(a), journalTokens(b))
}

export function countJournals(names = []) {
  const journals = []
  for (const name of names) {
    const tokens = journalTokens(name)
    if (!tokens.length) continue
    if (!journals.some((known) => sameJournalTokens(known, tokens))) journals.push(tokens)
  }
  return journals.length
}

function surname(name) {
  return String(name || '').trim().split(/\s+/).pop() || ''
}

/** The investigators the letter counts, by surname. Research staff are left out. Two people
 *  with one surname have their full names as `shortName`. */
export function buildInvestigatorRoster(researchers = []) {
  const rows = (researchers || []).filter((row) => row?._id && row.name && row.category !== 'staff')
  const uses = new Map()
  for (const { name } of rows) uses.set(surname(name), (uses.get(surname(name)) || 0) + 1)
  return rows
    .map(({ _id, name, slug }) => ({
      id: _id,
      name,
      shortName: uses.get(surname(name)) === 1 ? surname(name) : name,
      slug: typeof slug === 'string' ? slug : slug?.current || '',
    }))
    .sort((a, b) => a.shortName.localeCompare(b.shortName))
}

/**
 * Several years of the publication list taken together.
 *
 * `publications` are the records the publications page shows (exclusions already applied),
 * `provenance` its map of publication key to researcher ids, and `researchers` the roster
 * rows `{ _id, name, slug, category }`. Counts cover papers only. Conference abstracts are
 * counted on their own and take no part in pairs, and a record that repeats a paper is left out
 * of both, so papers plus abstracts plus repeated records equals the number of publications the
 * list shows for those years. `papers` holds every paper with the ids of its investigators, and
 * `pairs` who shared papers with whom, the most papers first.
 */
export function buildYearsInReview({ fromYear, toYear, publications = [], provenance = {}, researchers = [] } = {}) {
  const roster = buildInvestigatorRoster(researchers)
  const order = new Map(roster.map((investigator, index) => [investigator.id, index]))
  const repeats = findRepeatedRecords(publications)
  const papers = []
  let abstracts = 0
  let repeated = 0
  for (const publication of publications || []) {
    const year = Number(publication?.year)
    if (!(year >= fromYear && year <= toYear)) continue
    if (repeats.has(publication)) {
      repeated += 1
      continue
    }
    if (isConferenceAbstract(publication)) {
      abstracts += 1
      continue
    }
    // Provenance is the reviewed link between a paper and a researcher. Matching surnames
    // on the byline would count Matthew R Weir's papers for Matthew A Weir.
    const team = [...new Set(getProvenanceIds(publication, provenance) || [])]
      .filter((id) => order.has(id))
      .sort((a, b) => order.get(a) - order.get(b))
    papers.push({ publication, team })
  }

  const pairCounts = new Map()
  for (const { team } of papers) {
    team.forEach((a, index) => {
      for (const b of team.slice(index + 1)) pairCounts.set(`${a}|${b}`, (pairCounts.get(`${a}|${b}`) || 0) + 1)
    })
  }
  const pairs = [...pairCounts]
    .map(([key, count]) => {
      const [a, b] = key.split('|')
      return { a, b, count }
    })
    .sort((x, y) => y.count - x.count || order.get(x.a) - order.get(y.a) || order.get(x.b) - order.get(y.b))

  const years = []
  for (let year = fromYear; year <= toYear; year += 1) {
    years.push({ year, papers: papers.filter(({ publication }) => Number(publication.year) === year).length })
  }
  const active = new Set(papers.flatMap(({ team }) => team))
  const investigators = roster.filter((investigator) => active.has(investigator.id))

  return {
    fromYear,
    toYear,
    years,
    papers,
    totals: {
      papers: papers.length,
      abstracts,
      repeated,
      journals: countJournals(papers.map(({ publication }) => publication.journal)),
      sharedPapers: papers.filter(({ team }) => team.length > 1).length,
    },
    investigators,
    pairs,
    possiblePairs: (investigators.length * (investigators.length - 1)) / 2,
  }
}

export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`
}
