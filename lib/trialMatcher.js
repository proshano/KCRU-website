import { sanitizePatientProfile } from './patientProfileSchema.js'
import {
  evaluateUrineProteinConstraints,
  extractUrineProteinConstraintsFromTexts,
  hasExplicitUrineProteinConflict,
} from './urineProtein.js'

const DECISION_RANK = {
  match: 0,
  possible: 1,
  insufficient_info: 2,
  unlikely: 3,
}

const STATUS_RANK = {
  recruiting: 0,
  coming_soon: 1,
  active_not_recruiting: 2,
  completed: 3,
}

const DISEASE_TAGS_FOR_TEXT_INFERENCE = new Set([
  'iga_nephropathy',
  'fsgs_or_mcd',
  'adpkd',
  'alport_syndrome',
])

function normalizeString(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function normalizeList(value) {
  if (!Array.isArray(value)) return []
  return value.map((item) => normalizeString(item)).filter(Boolean)
}

function uniqueList(values) {
  return Array.from(new Set(values.filter(Boolean)))
}

function statusLabel(status) {
  if (status === 'recruiting') return 'Recruiting'
  if (status === 'coming_soon') return 'Coming soon'
  if (status === 'active_not_recruiting') return 'Active, not recruiting'
  return 'Completed'
}

function buildSortScore(result) {
  return result.matchedReasons.length * 10 - result.missingReasons.length * 3 - result.mismatchReasons.length * 20
}

function getTrialTextParts(trial) {
  return uniqueList([
    normalizeString(trial?.title),
    normalizeString(trial?.laySummary),
    ...normalizeList(trial?.inclusionCriteria),
  ])
}

function buildTrialHaystack(trial) {
  return getTrialTextParts(trial).join('\n')
}

function studyTextIndicatesIgANephropathy(text) {
  return (
    /\biga\s+nephropathy\b/i.test(text) ||
    /\bigan\b/i.test(text) ||
    /\bimmunoglobulin\s+a\s+nephropathy\b/i.test(text) ||
    /\bprimary\s+immunoglobulin\s+a\b/i.test(text) ||
    /\bimmunoglobulin\s+a\s+\(iga\)\s+nephropathy\b/i.test(text)
  )
}

function collectDiseaseFocusesFromText(text) {
  const normalized = normalizeString(text)
  const focuses = new Set()
  if (!normalized) return focuses

  if (studyTextIndicatesIgANephropathy(normalized)) focuses.add('iga_nephropathy')
  if (/\bfocal\s+segmental\s+glomerulosclerosis\b|\bfsgs\b/i.test(normalized)) focuses.add('fsgs_or_mcd')
  if (/\bminimal\s+change\s+disease\b/i.test(normalized)) focuses.add('fsgs_or_mcd')
  if (/\bmcd\b/i.test(normalized) && /\bglomerul|nephrotic|proteinuria/i.test(normalized)) {
    focuses.add('fsgs_or_mcd')
  }
  if (/\bc3\s+glomerulopathy\b|\bc3g\b/i.test(normalized)) focuses.add('c3_glomerulopathy')
  if (/\blupus\s+nephritis\b|\bactive\s+lupus\s+nephritis\b/i.test(normalized)) focuses.add('lupus_nephritis')
  if (/\bdiabetic\s+nephropathy\b|\bdiabetic\s+kidney\s+disease\b|\bdkd\b/i.test(normalized)) {
    focuses.add('diabetic_nephropathy')
  }
  if (/\badpkd\b|\bautosomal\s+dominant\s+polycystic\b/i.test(normalized)) focuses.add('adpkd')
  if (/\bpolycystic\s+kidney\s+disease\b/i.test(normalized)) focuses.add('adpkd')
  if (/\balport\b/i.test(normalized)) focuses.add('alport_syndrome')

  return focuses
}

function getProfileDiseaseFocuses(profile) {
  const focuses = new Set()
  for (const tag of profile?.populationTags || []) {
    if (DISEASE_TAGS_FOR_TEXT_INFERENCE.has(tag)) focuses.add(tag)
  }
  for (const focus of collectDiseaseFocusesFromText(profile?.diagnosis)) {
    focuses.add(focus)
  }
  return focuses
}

function setsOverlap(left, right) {
  for (const item of left) {
    if (right.has(item)) return true
  }
  return false
}

function studyTextIndicatesTransplantRecipientPopulation(text) {
  const value = text.toLowerCase()
  if (/\bkidney\s+transplant\s+recipients?\b/.test(value)) return true
  if (/\borgan\s+and\s+stem\s+cell\s+transplant\s+recipients?\b/.test(value)) return true
  if (/\btransplant\s+recipients?\s+with\b/.test(value)) return true
  if (/\bin\s+(?:child\s+and\s+adult\s+)?transplant\s+recipients?\b/.test(value)) return true
  if (/\btransplant\s+recipients?\b/.test(value) && /\b(covid|covid-19|sars)/i.test(value)) return true
  if (
    /\btransplant\s+recipients?\b/.test(value) &&
    /\b(amr|antibody[-\s]?mediated|antibody\s+mediated)\b/i.test(value)
  ) {
    return true
  }
  return false
}

// A mention in the background (or a separate CKD cohort) is not a requirement.
// Only use an explicit population in the inclusion criteria to reject a modality.
function dialysisRequirement(trial) {
  const lines = normalizeList(trial?.inclusionCriteria)
  const text = lines.filter((line) => /\b(?:dialysis|ha?emodialysis|hd|pd)\b/i.test(line)).join(' ').toLowerCase()
  if (!text) return null

  const mixedGroups = /\b(?:including|with or without|either on dialysis|approaching dialysis|no indications to start dialysis|dialysis or (?:ckd|e?gfr))\b/
  const alternative = /\bor (?:receiving |on )?(?:chronic |maintenance )*(?:ha?emo|peritoneal )?dialysis\b/
  const historical = /\b(?:history of|never (?:received|on)|not (?:on|receiving)) (?:maintenance )?(?:ha?emodialysis|peritoneal dialysis|hd|pd)\b/
  if (mixedGroups.test(text) || historical.test(text)) return null
  if (lines.some((line) => /^for (?:patients with )?(?:ckd|healthy controls)\b/i.test(line))) return null

  const negative = /\b(?:not (?:currently )?(?:on|receiving)|without|no|pre|non)[ -]?dialysis\b/.test(text)
  const hd = /\b(?:ha?emodialysis|hd)\b/.test(text)
  const pd = /\b(?:peritoneal dialysis|pd)\b/.test(text)
  if (alternative.test(text) && !(hd && pd)) return null
  if (negative) return hd || pd ? null : 'not_on_dialysis'
  if (hd && pd) return 'any_dialysis'
  // A reference to a dialysis unit, past treatment or a planned transition
  // is weaker than a requirement to be receiving that modality.
  if (hd || pd) {
    const treatment = /(?:^|\b(?:on|receiving|receive|undergoing|maintenance|chronic|weekly) )(?:ha?emodialysis|peritoneal dialysis|hd|pd)\b/
    if (!lines.some((line) => treatment.test(line.toLowerCase()))) return null
    return hd ? 'hemodialysis' : 'peritoneal_dialysis'
  }
  if (/\b(?:on|receiving|undergoing) (?:any form of |chronic |maintenance )*dialysis\b|\bdialysis patients?\b/.test(text)) {
    return 'any_dialysis'
  }
  return null
}

function dialysisConflicts(required, status) {
  if (!required || !status || required === status) return false
  if (required === 'not_on_dialysis' || status === 'not_on_dialysis') return true
  return required !== 'any_dialysis' && status !== 'any_dialysis'
}

function requiresDiabetes(trial) {
  return normalizeList(trial?.inclusionCriteria).some((line) =>
    /^(?:(?:diagnosis|history) of )?(?:type [12] )?diabetes(?: mellitus)?\.?$/i.test(line)
  )
}

export function hasExplicitStudyConflict(trial, profile) {
  return dialysisConflicts(dialysisRequirement(trial), profile.dialysisStatus)
    || (profile.hasDiabetes === false && requiresDiabetes(trial))
    || hasExplicitUrineProteinConflict(profile, normalizeList(trial?.inclusionCriteria))
}

function studyTextIndicatesChronicKidneyDisease(text) {
  return /\bckd\b|\bchronic\s+kidney\s+disease\b/i.test(text)
}

function studyTextIndicatesAcuteKidneyInjury(text) {
  return /\baki\b|\bacute\s+kidney\s+injury\b/i.test(text)
}

function studyTextIndicatesGlomerularDisease(text) {
  return /\bglomerul\w+|\bnephropathy\b|\bnephritis\b|\bnephrotic\b/i.test(text)
}

function studyTextIndicatesHypertension(text) {
  return /\bhypertension\b|\bhypertensive\b/i.test(text)
}

function studyTextIndicatesDiabetes(text) {
  return /\bdiabetes\b|\bdiabetic\b/i.test(text)
}

function studyTextIndicatesHealthyVolunteers(text) {
  return /\bhealthy\s+volunteers?\b/i.test(text)
}

function mergeMin(current, candidate) {
  if (!Number.isFinite(candidate)) return current
  if (!Number.isFinite(current)) return candidate
  return Math.max(current, candidate)
}

function mergeMax(current, candidate) {
  if (!Number.isFinite(candidate)) return current
  if (!Number.isFinite(current)) return candidate
  return Math.min(current, candidate)
}

function extractAgeConstraintFromText(text) {
  const value = normalizeString(text)
  if (!value) {
    return { minAgeYears: null, maxAgeYears: null, requiresKnownAge: false }
  }

  let minAgeYears = null
  let maxAgeYears = null
  let requiresKnownAge = false

  const rangePatterns = [
    /\b(?:age|aged)\s*(\d{1,3})\s*(?:to|-|–|and)\s*(\d{1,3})\b/i,
    /\b(\d{1,3})\s*(?:to|-|–)\s*(\d{1,3})\s*(?:years?|yrs?)\s+of\s+age\b/i,
  ]
  for (const pattern of rangePatterns) {
    const match = value.match(pattern)
    if (!match) continue
    const first = Number(match[1])
    const second = Number(match[2])
    minAgeYears = mergeMin(minAgeYears, Math.min(first, second))
    maxAgeYears = mergeMax(maxAgeYears, Math.max(first, second))
    requiresKnownAge = true
  }

  const minPatterns = [
    /\b(?:age|aged)\s*(?:>=|at least|over)\s*(\d{1,3})\b/i,
    /\b(\d{1,3})\s*(?:years?|yrs?)\s*(?:and older|or older|\+)\b/i,
  ]
  for (const pattern of minPatterns) {
    const match = value.match(pattern)
    if (!match) continue
    minAgeYears = mergeMin(minAgeYears, Number(match[1]))
    requiresKnownAge = true
  }

  const maxPatterns = [
    /\b(?:age|aged)\s*(?:<=|at most|under|younger than|up to)\s*(\d{1,3})\b/i,
    /\b(\d{1,3})\s*(?:years?|yrs?)\s*(?:and younger|or younger)\b/i,
  ]
  for (const pattern of maxPatterns) {
    const match = value.match(pattern)
    if (!match) continue
    maxAgeYears = mergeMax(maxAgeYears, Number(match[1]))
    requiresKnownAge = true
  }

  if (/\badults?\b/i.test(value)) {
    minAgeYears = mergeMin(minAgeYears, 18)
  }

  if (/\b(pediatric|children|child|adolescents?|teens?)\b/i.test(value) && !/\badults?\b/i.test(value)) {
    maxAgeYears = mergeMax(maxAgeYears, 17)
  }

  return { minAgeYears, maxAgeYears, requiresKnownAge }
}

// Studies frequently describe eGFR criteria as alternative cohorts ("eGFR ≥ 30 ..." for the
// main cohort AND "eGFR 20 to 29 ..." for a sub-cohort). We collect each threshold/range as a
// separate constraint so a patient can satisfy any one of them rather than their intersection.
const EGFR_KEYWORD_SOURCE = '(?:\\be?gfr\\b|estimated\\s+glomerular\\s+filtration\\s+rate)'

const EGFR_KEYWORD = new RegExp(EGFR_KEYWORD_SOURCE, 'ig')
const EGFR_RANGE = /(?:between\s+)?(>=|≥|>)?\s*(\d{1,3}(?:\.\d+)?)\s*(?:to|-|–|and)\s*(<=|≤|<)?\s*(\d{1,3}(?:\.\d+)?)\b/i
const EGFR_BOUND = /(>=|≥|>|<=|≤|<|at least|at most|greater than or equal to|less than or equal to|greater than|more than|above|less than|up to|under|below)\s*(\d{1,3}(?:\.\d+)?)(?!\d)/i

function extractEgfrConstraintListFromText(text) {
  const constraints = []
  // Each named eGFR opens a new clause. Keep both ends of a range together
  // and stop at the next lab, so a UACR threshold cannot become an eGFR.
  for (const part of normalizeString(text).split(EGFR_KEYWORD).slice(1)) {
    const clause = part.slice(0, 120).split(/[,;]|\.(?!\d)|\b(?:u?acr|u?pcr|proteinuria|potassium)\b/i)[0]
    const range = clause.match(EGFR_RANGE)
    if (range) {
      const [, lower, min, upper, max] = range
      constraints.push({
        minEgfr: Math.min(Number(min), Number(max)),
        maxEgfr: Math.max(Number(min), Number(max)),
        exclusiveMin: lower === '>',
        exclusiveMax: upper === '<',
      })
      continue
    }
    const bound = clause.match(EGFR_BOUND)
    if (!bound) continue
    const operator = bound[1].toLowerCase()
    const value = Number(bound[2])
    if (['>', '>=', '≥', 'at least', 'greater than or equal to', 'greater than', 'more than', 'above'].includes(operator)) {
      constraints.push({ minEgfr: value, maxEgfr: null, exclusiveMin: ['>', 'above', 'more than', 'greater than'].includes(operator) })
    } else {
      constraints.push({ minEgfr: null, maxEgfr: value, exclusiveMax: ['<', 'under', 'below', 'less than'].includes(operator) })
    }
  }
  return constraints
}

function extractStudyConstraints(rawTrial) {
  const parts = getTrialTextParts(rawTrial)
  const haystack = parts.join('\n')

  let minAgeYears = null
  let maxAgeYears = null
  let requiresKnownAge = false
  const egfrConstraints = []

  for (const part of parts) {
    const age = extractAgeConstraintFromText(part)
    minAgeYears = mergeMin(minAgeYears, age.minAgeYears)
    maxAgeYears = mergeMax(maxAgeYears, age.maxAgeYears)
    requiresKnownAge ||= age.requiresKnownAge

    egfrConstraints.push(...extractEgfrConstraintListFromText(part))
  }

  return {
    minAgeYears,
    maxAgeYears,
    requiresKnownAge,
    egfrConstraints,
    urineProteinConstraints: extractUrineProteinConstraintsFromTexts(parts),
    dialysis: dialysisRequirement(rawTrial),
    requiresDiabetes: requiresDiabetes(rawTrial),
    requiresTransplant: studyTextIndicatesTransplantRecipientPopulation(haystack),
  }
}

function ageFitsConstraint(ageYears, constraints) {
  if (ageYears === null) return false
  if (constraints.minAgeYears !== null && ageYears < constraints.minAgeYears) return false
  if (constraints.maxAgeYears !== null && ageYears > constraints.maxAgeYears) return false
  return constraints.minAgeYears !== null || constraints.maxAgeYears !== null
}

function egfrFitsAnyConstraint(egfr, constraints) {
  if (egfr === null) return false
  return constraints.some(({ minEgfr, maxEgfr, exclusiveMin, exclusiveMax }) => {
    if (minEgfr !== null && (exclusiveMin ? egfr <= minEgfr : egfr < minEgfr)) return false
    if (maxEgfr !== null && (exclusiveMax ? egfr >= maxEgfr : egfr > maxEgfr)) return false
    return true
  })
}

function profileIsOnDialysis(profile) {
  return profile.dialysisStatus
    ? profile.dialysisStatus !== 'not_on_dialysis'
    : profile.populationTags.includes('dialysis')
}

function profileIsTransplantRecipient(profile) {
  return profile.transplantStatus === 'kidney_transplant_recipient'
}

function studyEvidence(profile, rawTrial) {
  const haystack = buildTrialHaystack(rawTrial)
  const constraints = extractStudyConstraints(rawTrial)
  return {
    haystack,
    constraints,
    urineProtein: evaluateUrineProteinConstraints(profile, constraints.urineProteinConstraints),
    profileDiseaseFocuses: getProfileDiseaseFocuses(profile),
    studyDiseaseFocuses: collectDiseaseFocusesFromText(haystack),
  }
}

function collectMismatchReasons(profile, evidence) {
  const { constraints, urineProtein, profileDiseaseFocuses, studyDiseaseFocuses } = evidence
  const reasons = []

  if (profile.transplantStatus === 'no_transplant' && constraints.requiresTransplant) {
    reasons.push('Study text indicates kidney or organ transplant recipients; patient is not a transplant recipient.')
  }

  if (profileDiseaseFocuses.size && studyDiseaseFocuses.size && !setsOverlap(profileDiseaseFocuses, studyDiseaseFocuses)) {
    reasons.push('Study text targets a different kidney disease population than the reported diagnosis.')
  }

  if (profile.hasDiabetes === false && constraints.requiresDiabetes) {
    reasons.push('The study requires diabetes and the patient has no diabetes.')
  }

  if (dialysisConflicts(constraints.dialysis, profile.dialysisStatus)) {
    reasons.push('The reported dialysis status differs from the study requirement.')
  }

  if (profile.ageYears !== null && !ageFitsConstraint(profile.ageYears, constraints)) {
    if (constraints.minAgeYears !== null || constraints.maxAgeYears !== null) {
      reasons.push('Study text age criteria do not fit the reported age.')
    }
  }

  if (profile.egfr !== null && constraints.egfrConstraints.length && !egfrFitsAnyConstraint(profile.egfr, constraints.egfrConstraints)) {
    reasons.push('Study text eGFR criteria do not fit the reported eGFR.')
  }

  reasons.push(...urineProtein.mismatchReasons)

  return reasons
}

function collectMatchSignals(profile, evidence) {
  const { haystack, constraints, urineProtein, profileDiseaseFocuses, studyDiseaseFocuses } = evidence
  const reasons = []
  let score = 0

  if (profileDiseaseFocuses.size && studyDiseaseFocuses.size && setsOverlap(profileDiseaseFocuses, studyDiseaseFocuses)) {
    reasons.push('Study text aligns with the reported kidney diagnosis.')
    score += 15
  }

  if (profileIsOnDialysis(profile) && constraints.dialysis && constraints.dialysis !== 'not_on_dialysis') {
    const modality = constraints.dialysis === 'any_dialysis' ? 'dialysis' : constraints.dialysis.replace('_', ' ')
    reasons.push(`The study includes patients on ${modality}.`)
    score += constraints.dialysis === profile.dialysisStatus ? 24 : 20
  }

  if (profileIsTransplantRecipient(profile) && constraints.requiresTransplant) {
    reasons.push('Study text targets kidney transplant recipients.')
    score += 20
  }

  if (profile.populationTags.includes('chronic_kidney_disease') && studyTextIndicatesChronicKidneyDisease(haystack)) {
    reasons.push('Study text includes chronic kidney disease.')
    score += 10
  }

  if (profile.populationTags.includes('acute_kidney_injury') && studyTextIndicatesAcuteKidneyInjury(haystack)) {
    reasons.push('Study text includes acute kidney injury.')
    score += 10
  }

  if (profile.populationTags.includes('glomerular_disease') && studyTextIndicatesGlomerularDisease(haystack)) {
    reasons.push('Study text includes glomerular disease.')
    score += 10
  }

  if (profile.populationTags.includes('hypertension') && studyTextIndicatesHypertension(haystack)) {
    reasons.push('Study text includes hypertension.')
    score += 10
  }

  const diabetes = profile.hasDiabetes ?? profile.populationTags.includes('diabetes')
  if (diabetes && studyTextIndicatesDiabetes(haystack)) {
    reasons.push('Study text includes diabetes.')
    score += 10
  }

  if (profile.populationTags.includes('healthy_volunteer') && studyTextIndicatesHealthyVolunteers(haystack)) {
    reasons.push('Study text includes healthy volunteers.')
    score += 10
  }

  // Age and laboratory values alone do not establish the study population.
  const populationMatch = reasons.length > 0 && (!studyDiseaseFocuses.size || setsOverlap(profileDiseaseFocuses, studyDiseaseFocuses))

  if (ageFitsConstraint(profile.ageYears, constraints)) {
    reasons.push('Study text age criteria fit the reported age.')
    score += 5
  }

  if (egfrFitsAnyConstraint(profile.egfr, constraints.egfrConstraints)) {
    reasons.push('Study text eGFR criteria fit the reported eGFR.')
    score += 8
  }

  reasons.push(...urineProtein.matchedReasons)
  score += urineProtein.signalScore

  return {
    matchedReasons: uniqueList(reasons),
    signalScore: score,
    populationMatch,
  }
}

function collectMissingReasons(profile, { constraints, urineProtein }) {
  const reasons = []

  if (constraints.requiresKnownAge && profile.ageYears === null) {
    reasons.push('Study text includes an age range, but age is not yet known.')
  }

  if (constraints.egfrConstraints.length && profile.egfr === null) {
    reasons.push('Study text includes an eGFR criterion, but eGFR is not yet known.')
  }

  const requiresDialysis = constraints.dialysis && constraints.dialysis !== 'not_on_dialysis'
  if (requiresDialysis && !profileIsOnDialysis(profile)) {
    reasons.push('Study text targets patients on dialysis, but dialysis status is not yet known.')
  } else if (requiresDialysis && constraints.dialysis !== 'any_dialysis' && constraints.dialysis !== profile.dialysisStatus) {
    reasons.push('The coordinator needs to confirm the type of dialysis.')
  }

  if (constraints.requiresTransplant && !profileIsTransplantRecipient(profile)) {
    reasons.push('Study text targets transplant recipients, but transplant status is not yet known.')
  }

  reasons.push(...urineProtein.missingReasons)

  return uniqueList(reasons)
}

function hasProfileContext(profile) {
  return (
    Boolean(profile.diagnosis) ||
    profile.populationTags.length > 0 ||
    profile.ckdStage !== null ||
    profile.dialysisStatus !== null ||
    profile.transplantStatus !== null ||
    profile.hasDiabetes !== null ||
    profile.egfr !== null ||
    profile.hasAlbuminuria !== null ||
    profile.hasProteinuria !== null ||
    profile.ageYears !== null ||
    profile.sex !== null
  )
}

function buildResult(rawTrial, { decision, matchedReasons = [], missingReasons = [], mismatchReasons = [], score = 0, populationMatch = false }) {
  return {
    _id: rawTrial?._id,
    title: rawTrial?.title || 'Untitled study',
    slug: rawTrial?.slug || '',
    status: rawTrial?.status || 'recruiting',
    statusLabel: statusLabel(rawTrial?.status),
    decision,
    screeningSummary: normalizeString(rawTrial?.laySummary),
    matchedReasons,
    missingReasons,
    mismatchReasons,
    score,
    populationMatch,
  }
}

export function matchTrialToPatient(rawTrial, rawProfile) {
  const profile = sanitizePatientProfile(rawProfile)
  const evidence = studyEvidence(profile, rawTrial)
  const mismatchReasons = collectMismatchReasons(profile, evidence)
  if (mismatchReasons.length) {
    return buildResult(rawTrial, {
      decision: 'unlikely',
      mismatchReasons,
      score: -250,
    })
  }

  const { matchedReasons, signalScore, populationMatch } = collectMatchSignals(profile, evidence)
  const missingReasons = collectMissingReasons(profile, evidence)
  const profileHasContext = hasProfileContext(profile)
  const decision = signalScore >= 20 && missingReasons.length === 0 ? 'match' : profileHasContext ? 'possible' : 'insufficient_info'

  return buildResult(rawTrial, {
    decision,
    matchedReasons,
    missingReasons,
    populationMatch,
    score: signalScore + buildSortScore({ matchedReasons, missingReasons, mismatchReasons: [] }),
  })
}

export function rankTrialMatches(trials = [], profile) {
  return trials
    .map((trial) => matchTrialToPatient(trial, profile))
    .filter(Boolean)
    .sort((left, right) => {
      const decisionDiff = DECISION_RANK[left.decision] - DECISION_RANK[right.decision]
      if (decisionDiff !== 0) return decisionDiff

      const scoreDiff = right.score - left.score
      if (scoreDiff !== 0) return scoreDiff

      const statusDiff = (STATUS_RANK[left.status] ?? 99) - (STATUS_RANK[right.status] ?? 99)
      if (statusDiff !== 0) return statusDiff

      return left.title.localeCompare(right.title)
    })
}

function buildCatalogSummary(trial) {
  const parts = []
  const summary = normalizeString(trial?.laySummary)
  if (summary) {
    parts.push(`Summary: ${JSON.stringify(summary)}`)
  }

  const inclusionHighlights = normalizeList(trial?.inclusionCriteria).slice(0, 2)
  if (inclusionHighlights.length) {
    parts.push(`Inclusion highlights: ${JSON.stringify(inclusionHighlights.join(' | '))}`)
  }

  return parts
}

/**
 * `includeDetail: false` emits titles and statuses only. The conversation turn uses that form and
 * gets its clinical detail from the (bounded) eligibility catalog instead, so the lay summaries —
 * patient-facing prose that is the single largest part of this prompt — are not sent on every
 * turn. The ranking turn still receives full summaries and criteria for its shortlist.
 */
export function buildTrialCatalogForPrompt(trials = [], { includeDetail = true } = {}) {
  return trials
    .map((trial) => {
      const detail = includeDetail ? buildCatalogSummary(trial) : []
      const parts = [`${trial.title} (${statusLabel(trial.status)})`, ...detail].filter(Boolean)
      return parts.length ? `- ${parts.join(' | ')}` : null
    })
    .filter(Boolean)
    .join('\n')
}
