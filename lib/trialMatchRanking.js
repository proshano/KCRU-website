import { getAnsweredProfileFieldCount, sanitizePatientProfile } from './patientProfileSchema.js'
import { generateTrialMatchStudyRanking } from './summaries.js'
import { hasExplicitStudyConflict, rankTrialMatches } from './trialMatcher.js'
import {
  TRIAL_PRESCREEN_CKD_STAGE_LABELS,
  TRIAL_PRESCREEN_DIALYSIS_STATUS_LABELS,
  TRIAL_PRESCREEN_POPULATION_LABELS,
  TRIAL_PRESCREEN_TRANSPLANT_STATUS_LABELS,
} from './trialPrescreen.js'

/**
 * Study ranking for the trial matching assistant: the shortlist the LLM reads, the LLM call with
 * its rule-based fallback, and the fixed replies that frame the results.
 *
 * The ranking runs in its own request (`/api/trials/match/rank`) rather than inside the chat turn.
 * It is the slow half of a results turn (a second LLM call, with more reasoning than the chat
 * turn), so the chat route answers `rankingPending` as soon as the profile is ready and the widget
 * shows that reply while it posts the same transcript and profile here.
 */

export const MAX_RESULTS = 6
export const MAX_LLM_RANK_STUDIES = 12
/** When at least one match/possible exists, limit how many insufficient_info rows appear in the top list. */
export const MAX_INSUFFICIENT_WHEN_BETTER_EXISTS = 2
export const RANKING_MAX_TOKENS = 1200
export const RANKING_TEMPERATURE = 0

export const RESULTS_READY_REPLY = 'See the potential studies below. A coordinator would confirm final eligibility.'
export const NO_RESULTS_REPLY =
  'I couldn’t identify a close fit among the recruiting studies. You can add more details or browse all studies.'
export const RANKING_PENDING_FALLBACK_REPLY = 'Checking the recruiting studies now.'

function sanitizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function tokenizeQuery(text) {
  return sanitizeText(text)
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .map((t) => t.trim())
    .filter(Boolean)
    .filter((t) => t.length >= 4)
}

function buildStudyHaystack(study) {
  const inc = Array.isArray(study?.inclusionCriteria) ? study.inclusionCriteria.join(' ') : ''
  return sanitizeText([study?.title, study?.laySummary, inc].filter(Boolean).join(' '))
}

export function getLastUserMessage(messages) {
  if (!Array.isArray(messages) || !messages.length) return null
  return [...messages].reverse().find((message) => message?.role === 'user')
}

export function sliceRankedTrialMatches(ranked, maxResults = MAX_RESULTS) {
  if (!Array.isArray(ranked) || !ranked.length) return []
  const hasMatchOrPossible = ranked.some((r) => r.decision === 'match' || r.decision === 'possible')
  let insufficientKept = 0
  const out = []
  for (const r of ranked) {
    if (out.length >= maxResults) break
    if (r.decision === 'insufficient_info') {
      if (hasMatchOrPossible && insufficientKept >= MAX_INSUFFICIENT_WHEN_BETTER_EXISTS) continue
      insufficientKept += 1
    }
    out.push(r)
  }
  return out
}

// Score the roster once. Apply text relevance BEFORE taking the first twelve:
// appending keyword hits to a full shortlist silently lost them on larger rosters.
export function prepareTrialRanking(studies, profile, messages = []) {
  const recruiting = (Array.isArray(studies) ? studies : []).filter((study) => study?._id && study.status === 'recruiting')
  const byId = new Map(recruiting.map((study) => [study._id, study]))
  const rules = rankTrialMatches([...byId.values()], profile)
  const diagnosis = sanitizeText(profile?.diagnosis).toLowerCase()
  const words = new Set(messages.filter((m) => m?.role === 'user').flatMap((m) => tokenizeQuery(m.content)))
  const candidates = rules.map((row) => {
    const study = byId.get(row._id)
    const text = buildStudyHaystack(study).toLowerCase()
    const diagnosisHit = diagnosis.length >= 3 && text.includes(diagnosis)
    const hits = [...words].filter((word) => text.includes(word)).length
    // Complex cohorts can fool the rules. Preserve an explicit diagnosis hit
    // for the model even if the heuristic score is negative.
    const score = (diagnosisHit ? 50 : 0) + Math.min(hits, 3) * 5 + Math.max(-10, row.score)
    return { study, score }
  })
  const shortlist = candidates.sort((a, b) => b.score - a.score)
    .slice(0, MAX_LLM_RANK_STUDIES)
    .map(({ study }) => study)
  const selected = new Set(shortlist.map((study) => study._id))
  return { shortlist, rules: rules.filter((row) => selected.has(row._id)) }
}

export function buildLlmRankingShortlist(studies, profile, messages) {
  return prepareTrialRanking(studies, profile, messages).shortlist
}

const URINE_PROTEIN_UNIT_LABELS = {
  mg_per_mmol: 'mg/mmol',
  mg_per_g: 'mg/g',
  g_per_g: 'g/g',
  mg_per_day: 'mg/day',
  g_per_day: 'g/day',
}

function formatNumber(value) {
  return Number.isFinite(value) ? String(value) : null
}

/** The urine protein values the user actually reported, without the estimated cross-format ones. */
function listReportedUrineProtein(urineProtein) {
  const items = []
  const measures = [
    ['ACR', urineProtein?.acr],
    ['PCR', urineProtein?.pcr],
    ['24-hour protein', urineProtein?.protein24h],
  ]
  for (const [label, measure] of measures) {
    if (!measure || measure.source !== 'reported') continue
    const value = formatNumber(measure.reportedValue)
    if (value === null) continue
    const unit = URINE_PROTEIN_UNIT_LABELS[measure.reportedUnit]
    items.push(unit ? `${label} ${value} ${unit}` : `${label} ${value}`)
  }
  return items
}

/**
 * Whether a profile carries anything to rank on. Deliberately looser than
 * `hasMeaningfulPatientProfile` (two answered fields): dialysis status on its own is enough for
 * a first-turn ranking (see `hasSingleTurnMatchReadyProfile`), so the only profile refused here
 * is one that says nothing at all, which the widget never sends but a bare API caller could.
 */
export function hasRankableProfile(profile) {
  return getAnsweredProfileFieldCount(profile) > 0
}

/**
 * The assistant's reply for the turn that hands over to the ranking request. It lists what the
 * profile holds, so the person sees what was understood while the ranking runs, and a misread
 * detail shows up before the results do rather than after. It is deliberately briefer than
 * `getPatientProfileSummary`: reported values only, no estimated conversions or provenance.
 */
export function buildRankingProfileSummary(profile) {
  const current = sanitizePatientProfile(profile)
  const candidates = []

  if (current.ageYears !== null) candidates.push(`Age ${current.ageYears}`)
  if (current.sex) candidates.push(current.sex === 'female' ? 'Female' : 'Male')
  if (current.diagnosis) candidates.push(current.diagnosis)
  const statusLabels = [
    current.ckdStage ? TRIAL_PRESCREEN_CKD_STAGE_LABELS[current.ckdStage] || current.ckdStage : null,
    current.dialysisStatus
      ? TRIAL_PRESCREEN_DIALYSIS_STATUS_LABELS[current.dialysisStatus] || current.dialysisStatus
      : null,
    current.transplantStatus
      ? TRIAL_PRESCREEN_TRANSPLANT_STATUS_LABELS[current.transplantStatus] || current.transplantStatus
      : null,
  ].filter(Boolean)
  // A population tag that only restates the diagnosis or a status ("Dialysis" next to
  // "Hemodialysis", "IgA nephropathy" twice) adds nothing to the reply.
  const restated = [current.diagnosis, ...statusLabels].filter(Boolean).map((item) => sanitizeText(item).toLowerCase())
  for (const tag of current.populationTags) {
    const label = TRIAL_PRESCREEN_POPULATION_LABELS[tag] || tag
    const key = sanitizeText(label).toLowerCase()
    if (tag === 'diabetes' && current.hasDiabetes !== null) continue
    if (tag === 'chronic_kidney_disease' && current.ckdStage) continue
    if (restated.some((item) => item.includes(key) || key.includes(item))) continue
    candidates.push(label)
  }
  candidates.push(...statusLabels)
  if (current.hasDiabetes !== null) candidates.push(`Diabetes: ${current.hasDiabetes ? 'Yes' : 'No'}`)
  if (current.egfr !== null) candidates.push(`eGFR ${formatNumber(current.egfr)}`)
  const urineProteinItems = listReportedUrineProtein(current.urineProtein)
  if (urineProteinItems.length) {
    candidates.push(...urineProteinItems)
  } else {
    if (current.hasAlbuminuria !== null) candidates.push(`Albuminuria: ${current.hasAlbuminuria ? 'Yes' : 'No'}`)
    if (current.hasProteinuria !== null) candidates.push(`Proteinuria: ${current.hasProteinuria ? 'Yes' : 'No'}`)
  }

  const seen = new Set()
  const items = []
  for (const rawItem of candidates) {
    const item = sanitizeText(rawItem)
    const key = item.toLowerCase()
    if (!key || seen.has(key)) continue
    seen.add(key)
    items.push(item)
  }
  return items.join(', ')
}

export function buildRankingPendingReply(profile) {
  const summary = buildRankingProfileSummary(profile)
  return summary ? `Checking the recruiting studies for: ${summary}.` : RANKING_PENDING_FALLBACK_REPLY
}

/**
 * Ranks the recruiting studies for a profile: LLM ranking over the shortlist, with the
 * rule-based ranking as the fallback when the LLM call fails or returns nothing.
 */
export async function rankStudiesForProfile({ studies = [], profile = {}, messages = [], llmOptions = {} } = {}) {
  const current = sanitizePatientProfile(profile)
  const { shortlist, rules } = prepareTrialRanking(studies, current, messages)
  if (!shortlist.length) return []
  const byId = new Map(shortlist.map((study) => [study._id, study]))
  const supported = rules.filter((row) => row.populationMatch && row.decision !== 'unlikely')

  try {
    const ranked = await generateTrialMatchStudyRanking(
      { profile: current, studies: shortlist },
      { ...llmOptions, maxTokens: RANKING_MAX_TOKENS, temperature: RANKING_TEMPERATURE }
    )
    if (ranked.length) {
      return ranked.filter((row) => !hasExplicitStudyConflict(byId.get(row._id), current))
    }
  } catch (error) {
    if (llmOptions.signal?.aborted || !supported.length) throw error
    console.warn('[trial-match-rank] Ranking unavailable, using study text')
  }

  // A plausible age or lab value is not enough to recommend an unrelated study.
  return sliceRankedTrialMatches(supported, MAX_RESULTS).map((row) => ({ ...row, decision: 'possible', fallback: true }))
}

/** The reply and completion flag that go with a set of ranked results. */
export function describeRankingOutcome(results) {
  const list = Array.isArray(results) ? results : []
  return {
    results: list,
    reply: list.length ? RESULTS_READY_REPLY : NO_RESULTS_REPLY,
    conversationComplete: list.length > 0,
  }
}
