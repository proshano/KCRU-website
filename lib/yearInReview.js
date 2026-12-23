import { getProvenanceIds } from './publicationIdentity.js'
import { comparePublicationsByDisplayDate, getPublicationHref } from './publicationUtils.js'

// The year in review: one year of the public publication list as counts, co-author pairs and
// topics (`/year-in-review/[year]`), and several years taken together for the letter at
// `/year-in-review`. Everything here is computed from the list the publications page shows,
// so this module stays free of Sanity and browser-safe.

// A year's page opens on 1 December of that year; before then the year is too thin to review.
export const YEAR_IN_REVIEW_OPENS_MONTH = 12
// Only the newest years keep a page. The publication list reaches further back, which is
// what lets the oldest page still compare itself with the year before.
export const YEAR_IN_REVIEW_YEARS_SHOWN = 3
export const YEAR_IN_REVIEW_TOPIC_LIMIT = 10
export const YEAR_IN_REVIEW_METHOD_LIMIT = 6
export const YEAR_IN_REVIEW_FEATURED_LIMIT = 6
export const YEAR_IN_REVIEW_FEATURED_MIN_INVESTIGATORS = 3

/** Years that have a page, newest first: the last finished years, plus the current year from
 *  December, never more than `YEAR_IN_REVIEW_YEARS_SHOWN` and never before the first year of
 *  the publication list. */
export function listYearInReviewYears({ sinceYear, now = new Date() } = {}) {
  const first = Number(sinceYear)
  if (!Number.isInteger(first)) return []
  const currentYear = now.getUTCFullYear()
  const last = now.getUTCMonth() + 1 >= YEAR_IN_REVIEW_OPENS_MONTH ? currentYear : currentYear - 1
  const years = []
  for (let year = last; year >= first && years.length < YEAR_IN_REVIEW_YEARS_SHOWN; year -= 1) years.push(year)
  return years
}

/** The year a `/year-in-review/[year]` segment names, or null when it has no page. */
export function parseYearInReviewParam(value, options) {
  const text = String(value ?? '').trim()
  if (!/^\d{4}$/.test(text)) return null
  const year = Number(text)
  return listYearInReviewYears(options).includes(year) ? year : null
}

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

// Chart colours. Three hues are the most that stay distinguishable for colour-blind readers
// when any two can sit next to each other, so the first two sites and the PhD scientists get
// one each and any further group is grey. Names are always shown beside the colour.
const SITE_COLORS = ['#257de0', '#f47230']
const SCIENTIST_COLOR = '#00b894'
const OTHER_GROUP_COLOR = '#8a8a8a'

function surname(name) {
  return String(name || '').trim().split(/\s+/).pop() || ''
}

/** The investigators the review counts and the groups that colour them: each primary study
 *  site, clinical investigators without one, and PhD scientists. Research staff are left
 *  out. Groups come from the whole roster, not from who published in a year, so a group
 *  keeps its colour on every year's page. */
export function buildInvestigatorRoster(researchers = []) {
  const sites = new Map()
  const rows = []
  let hasClinical = false
  let hasScientists = false
  for (const researcher of researchers || []) {
    if (!researcher?._id || !researcher.name || researcher.category === 'staff') continue
    let groupKey = 'clinical'
    if (researcher.category === 'phd') {
      groupKey = 'phd'
      hasScientists = true
    } else if (researcher.site?._id && researcher.site.name) {
      groupKey = `site:${researcher.site._id}`
      sites.set(groupKey, researcher.site.name)
    } else {
      hasClinical = true
    }
    rows.push({
      id: researcher._id,
      name: researcher.name,
      slug: typeof researcher.slug === 'string' ? researcher.slug : researcher.slug?.current || '',
      groupKey,
    })
  }

  const groups = [...sites]
    .sort((a, b) => a[1].localeCompare(b[1]))
    .map(([key, label], index) => ({ key, label, kind: 'site', color: SITE_COLORS[index] || OTHER_GROUP_COLOR }))
  if (hasClinical) groups.push({ key: 'clinical', label: 'Clinical investigators', kind: 'clinical', color: OTHER_GROUP_COLOR })
  if (hasScientists) groups.push({ key: 'phd', label: 'PhD scientists', kind: 'scientist', color: SCIENTIST_COLOR })

  const surnameUses = new Map()
  for (const row of rows) surnameUses.set(surname(row.name), (surnameUses.get(surname(row.name)) || 0) + 1)
  const groupOrder = new Map(groups.map((group, index) => [group.key, index]))
  const investigators = rows
    .map((row, index) => ({
      ...row,
      shortName: surnameUses.get(surname(row.name)) === 1 ? surname(row.name) : row.name,
      index,
    }))
    .sort((a, b) => groupOrder.get(a.groupKey) - groupOrder.get(b.groupKey) || a.index - b.index)
    .map(({ index, ...row }) => row)

  return { investigators, groups }
}

function tally(papers, field) {
  const counts = new Map()
  for (const { publication, team } of papers) {
    for (const value of new Set(publication[field] || [])) {
      if (!value) continue
      const entry = counts.get(value) || { name: value, count: 0, investigators: new Set() }
      entry.count += 1
      for (const id of team) entry.investigators.add(id)
      counts.set(value, entry)
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
}

function summarizeYears({ fromYear, toYear, publications, provenance, roster, repeats }) {
  const order = new Map(roster.investigators.map((investigator, index) => [investigator.id, index]))
  const groupOf = new Map(roster.investigators.map((investigator) => [investigator.id, investigator.groupKey]))
  const kindOf = new Map(roster.groups.map((group) => [group.key, group.kind]))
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
  const active = new Set()
  let sharedPapers = 0
  let threeOrMore = 0
  let crossSitePapers = 0
  let clinicianScientistPapers = 0
  for (const { team } of papers) {
    for (const id of team) active.add(id)
    if (team.length < 2) continue
    sharedPapers += 1
    if (team.length >= 3) threeOrMore += 1
    const groups = new Set(team.map((id) => groupOf.get(id)))
    const kinds = [...groups].map((key) => kindOf.get(key))
    if (kinds.filter((kind) => kind === 'site').length >= 2) crossSitePapers += 1
    if (kinds.includes('scientist') && kinds.some((kind) => kind !== 'scientist')) clinicianScientistPapers += 1
    for (let i = 0; i < team.length; i += 1) {
      for (let j = i + 1; j < team.length; j += 1) {
        const key = `${team[i]}|${team[j]}`
        pairCounts.set(key, (pairCounts.get(key) || 0) + 1)
      }
    }
  }

  const pairs = [...pairCounts]
    .map(([key, count]) => {
      const [a, b] = key.split('|')
      return { a, b, count }
    })
    .sort((x, y) => y.count - x.count || order.get(x.a) - order.get(y.a) || order.get(x.b) - order.get(y.b))

  return {
    papers,
    abstracts,
    repeated,
    journals: countJournals(papers.map(({ publication }) => publication.journal)),
    sharedPapers,
    threeOrMore,
    crossSitePapers,
    clinicianScientistPapers,
    pairs,
    active,
  }
}

function cleanTitle(title) {
  return String(title || '').trim().replace(/\.$/, '')
}

/**
 * One year of the publication list.
 *
 * `publications` are the records the publications page shows (exclusions already applied),
 * `provenance` its map of publication key to researcher ids, and `researchers` the roster
 * rows `{ _id, name, slug, category, site: { _id, name } }`. Counts cover papers only;
 * conference abstracts are counted on their own and take no part in pairs or topics, and a
 * record that repeats a paper is left out of both. For a year, papers plus abstracts plus
 * repeated records equals the number of publications the list shows.
 */
export function buildYearInReview({ year, publications = [], provenance = {}, researchers = [], sinceYear } = {}) {
  const roster = buildInvestigatorRoster(researchers)
  const byId = new Map(roster.investigators.map((investigator) => [investigator.id, investigator]))
  const repeats = findRepeatedRecords(publications)
  const current = summarizeYears({ fromYear: year, toYear: year, publications, provenance, roster, repeats })
  const firstYear = Number.isInteger(Number(sinceYear)) ? Number(sinceYear) : year
  const previous = year - 1 >= firstYear
    ? summarizeYears({ fromYear: year - 1, toYear: year - 1, publications, provenance, roster, repeats })
    : null

  const previousTopics = previous ? new Map(tally(previous.papers, 'topics').map((topic) => [topic.name, topic.count])) : null
  const topics = tally(current.papers, 'topics').slice(0, YEAR_IN_REVIEW_TOPIC_LIMIT).map((topic) => ({
    name: topic.name,
    count: topic.count,
    previousCount: previousTopics ? previousTopics.get(topic.name) || 0 : null,
    investigators: topic.investigators.size,
  }))
  const plain = (entries) => entries.map(({ name, count }) => ({ name, count }))

  const shared = current.papers
    .filter(({ team }) => team.length >= YEAR_IN_REVIEW_FEATURED_MIN_INVESTIGATORS)
    .sort((a, b) => b.team.length - a.team.length || comparePublicationsByDisplayDate(a.publication, b.publication))
  const featured = shared.slice(0, YEAR_IN_REVIEW_FEATURED_LIMIT).map(({ publication, team }) => ({
    title: cleanTitle(publication.title),
    journal: publication.journal || '',
    href: getPublicationHref(publication) || '',
    laySummary: publication.laySummary || '',
    investigators: team.map((id) => ({ name: byId.get(id).name, slug: byId.get(id).slug })),
  }))

  const investigators = roster.investigators.filter((investigator) => current.active.has(investigator.id))
  const withPartner = new Set(current.pairs.flatMap((pair) => [pair.a, pair.b]))

  return {
    year,
    totals: {
      papers: current.papers.length,
      abstracts: current.abstracts,
      repeated: current.repeated,
      journals: current.journals,
      sharedPapers: current.sharedPapers,
      threeOrMore: current.threeOrMore,
      crossSitePapers: current.crossSitePapers,
      clinicianScientistPapers: current.clinicianScientistPapers,
    },
    previous: previous
      ? { year: year - 1, papers: previous.papers.length, journals: previous.journals, sharedPapers: previous.sharedPapers }
      : null,
    rosterSize: roster.investigators.length,
    investigators,
    groups: roster.groups,
    pairs: current.pairs,
    possiblePairs: (investigators.length * (investigators.length - 1)) / 2,
    investigatorsWithPartner: withPartner.size,
    topics,
    designs: plain(tally(current.papers, 'studyDesign')),
    methods: plain(tally(current.papers, 'methodologicalFocus').slice(0, YEAR_IN_REVIEW_METHOD_LIMIT)),
    featured,
    featuredTotal: shared.length,
  }
}

/**
 * Several years of the publication list taken together, counted by the same rules as one
 * year's page. `years` gives the papers in each year, `papers` every paper with the ids of
 * its investigators, and `steadyPairs` the number of pairs who shared a paper in every year
 * of the span.
 */
export function buildYearsInReview({ fromYear, toYear, publications = [], provenance = {}, researchers = [] } = {}) {
  const roster = buildInvestigatorRoster(researchers)
  const repeats = findRepeatedRecords(publications)
  const span = summarizeYears({ fromYear, toYear, publications, provenance, roster, repeats })

  const years = []
  let steady = null
  for (let year = fromYear; year <= toYear; year += 1) {
    const one = summarizeYears({ fromYear: year, toYear: year, publications, provenance, roster, repeats })
    years.push({ year, papers: one.papers.length })
    const keys = new Set(one.pairs.map((pair) => `${pair.a}|${pair.b}`))
    steady = steady ? new Set([...steady].filter((key) => keys.has(key))) : keys
  }

  const investigators = roster.investigators.filter((investigator) => span.active.has(investigator.id))
  const partners = new Map(investigators.map((investigator) => [investigator.id, 0]))
  for (const pair of span.pairs) {
    partners.set(pair.a, (partners.get(pair.a) || 0) + 1)
    partners.set(pair.b, (partners.get(pair.b) || 0) + 1)
  }
  const partnerCounts = [...partners.values()]

  return {
    fromYear,
    toYear,
    years,
    papers: span.papers,
    totals: {
      papers: span.papers.length,
      abstracts: span.abstracts,
      repeated: span.repeated,
      journals: span.journals,
      sharedPapers: span.sharedPapers,
      threeOrMore: span.threeOrMore,
      crossSitePapers: span.crossSitePapers,
      clinicianScientistPapers: span.clinicianScientistPapers,
    },
    rosterSize: roster.investigators.length,
    investigators,
    groups: roster.groups,
    pairs: span.pairs,
    possiblePairs: (investigators.length * (investigators.length - 1)) / 2,
    investigatorsWithPartner: partnerCounts.filter((count) => count > 0).length,
    // The smallest number of co-authors any one investigator has among the others.
    fewestPartners: partnerCounts.length ? Math.min(...partnerCounts) : 0,
    steadyPairs: steady ? steady.size : 0,
    farthest: farthestApart(investigators, span.pairs),
  }
}

// The most shared papers it takes to get from any investigator to any other, going from
// co-author to co-author, or null when someone cannot be reached that way.
function farthestApart(investigators, pairs) {
  const beside = new Map(investigators.map(({ id }) => [id, new Set()]))
  for (const { a, b } of pairs) {
    beside.get(a)?.add(b)
    beside.get(b)?.add(a)
  }
  let farthest = 0
  for (const { id } of investigators) {
    const steps = new Map([[id, 0]])
    for (const [current, step] of steps) {
      for (const next of beside.get(current)) if (!steps.has(next)) steps.set(next, step + 1)
    }
    if (steps.size < investigators.length) return null
    farthest = Math.max(farthest, ...steps.values())
  }
  return farthest
}

/**
 * What the co-author chart is given: the investigators as nodes in roster order with their
 * group's colour, the pairs as `[index, index, shared papers]`, and only the groups that
 * have an investigator. Takes a year's review or a span's.
 */
export function buildNetworkView({ investigators = [], groups = [], pairs = [] } = {}) {
  const colorOf = new Map(groups.map((group) => [group.key, group.color]))
  const position = new Map(investigators.map((investigator, index) => [investigator.id, index]))
  return {
    nodes: investigators.map(({ name, shortName, slug, groupKey }) => ({
      name,
      shortName,
      slug,
      groupKey,
      color: colorOf.get(groupKey),
    })),
    links: pairs.map((pair) => [position.get(pair.a), position.get(pair.b), pair.count]),
    groups: groups.filter((group) => investigators.some((investigator) => investigator.groupKey === group.key)),
  }
}

export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`
}

/** The opening sentences, written from the counts alone. It states no trend: the topic tags
 *  come from a classifier that has been revised, so year-to-year shifts are approximate. */
export function buildYearInReviewSummary(review, { inProgress = false } = {}) {
  if (!review?.totals?.papers) return ''
  const { totals, investigators, rosterSize, topics, year } = review
  const who = investigators.length === rosterSize
    ? `the ${pluralize(rosterSize, 'investigator')} on this site`
    : `${investigators.length} of the ${pluralize(rosterSize, 'investigator')} on this site`
  const opening = inProgress ? `So far in ${year}` : `In ${year}`
  const abstracts = totals.abstracts ? ` and presented ${pluralize(totals.abstracts, 'conference abstract')}` : ''
  const sentences = [
    `${opening}, ${who} published ${pluralize(totals.papers, 'paper')} in ${pluralize(totals.journals, 'journal')}${abstracts}.`,
  ]

  const [first, second] = topics
  if (first && second && first.count === second.count) {
    sentences.push(`The most common topics were ${first.name} and ${second.name}, at ${pluralize(first.count, 'paper')} each.`)
  } else if (first && second) {
    sentences.push(`The most common topics were ${first.name} (${pluralize(first.count, 'paper')}) and ${second.name} (${second.count}).`)
  } else if (first) {
    sentences.push(`The most common topic was ${first.name} (${pluralize(first.count, 'paper')}).`)
  }

  if (totals.sharedPapers) {
    sentences.push(
      totals.sharedPapers === 1
        ? 'One paper carried the names of two or more of these investigators.'
        : `${totals.sharedPapers} papers carried the names of two or more of these investigators.`
    )
  }
  return sentences.join(' ')
}
