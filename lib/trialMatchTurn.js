import { mergePatientProfiles, sanitizePatientProfile } from './patientProfileSchema.js'
import { buildTrialEligibilityCatalogForPrompt, generateTrialMatchConversation } from './summaries.js'
import { NO_STUDIES_REPLY } from './trialMatchApi.js'
import {
  isConversationAlreadyComplete,
  isOffTopicConversation,
  selectTrialMatchFollowUp,
  shouldRankTrialMatches,
} from './trialMatchChat.js'
import {
  NO_RESULTS_REPLY,
  RESULTS_READY_REPLY,
  buildRankingPendingReply,
  getLastUserMessage,
  hasRankableProfile,
  prepareTrialRanking,
} from './trialMatchRanking.js'
import { buildTrialCatalogForPrompt } from './trialMatcher.js'
import {
  hasQuantitativeUrineProteinData,
  isQuantitativeUrineProteinUnavailable,
  parseUrineProteinProfileFromText,
  parseUrineProteinSignalsFromText,
} from './urineProtein.js'

const MAX_USER_TURNS = 5
const FOLLOW_UPS = {
  renal_status: 'What is the most recent eGFR? If the patient is on dialysis, share the type instead.',
  urine_protein: 'Do you have a recent ACR, PCR or 24-hour urine protein value? You can skip this if it’s unavailable.',
}

const DIALYSIS = new Map([
  ['hemodialysis', 'hemodialysis'], ['haemodialysis', 'hemodialysis'], ['hd', 'hemodialysis'],
  ['peritoneal dialysis', 'peritoneal_dialysis'], ['pd', 'peritoneal_dialysis'], ['dialysis', 'any_dialysis'],
])

const DIAGNOSES = new Map([
  ['iga', 'IgA nephropathy'], ['igan', 'IgA nephropathy'], ['iga nephropathy', 'IgA nephropathy'],
  ['ckd', 'Chronic kidney disease'], ['chronic kidney disease', 'Chronic kidney disease'],
  ['fsgs', 'FSGS'], ['adpkd', 'ADPKD'], ['lupus nephritis', 'Lupus nephritis'],
  ['alport syndrome', 'Alport syndrome'], ['minimal change disease', 'Minimal change disease'],
  ['c3g', 'C3 glomerulopathy'], ['c3 glomerulopathy', 'C3 glomerulopathy'],
])

const RATIO = /\bu?(?:acr|pcr)\s*[:=]?\s*\d+(?:\.\d+)?(?:\s*(?:mg\/mmol|mg\/g|g\/g))?\b/i
const EGFR = /\be?gfr\s*[:=]?\s*(\d{1,3}(?:\.\d+)?)\b/i

// Bypass extraction only when the entire message is understood. Extra words,
// duplicate values, comparisons and negations all go through the usual model.
function readShorthand({ text, profile, firstTurn, previousReply, urineProtein }) {
  if (!firstTurn && !hasRankableProfile(profile)) return null
  const input = text.toLowerCase().replace(/\.$/, '').trim()
  const dialysisStatus = DIALYSIS.get(input.replace(/^(?:patient )?(?:on |receiving )?/, ''))
  if (dialysisStatus && (firstTurn || previousReply === FOLLOW_UPS.renal_status)) {
    return { dialysisStatus }
  }

  if (!firstTurn && Object.values(FOLLOW_UPS).includes(previousReply) &&
    /^(?:not available|unknown|unavailable|skip|i don['’]?t know)$/.test(input)) return {}

  const ratio = input.match(RATIO)?.[0]
  if (ratio && !hasQuantitativeUrineProteinData(urineProtein)) return null
  if (!firstTurn && previousReply === FOLLOW_UPS.urine_protein) {
    return ratio === input ? {} : null
  }

  const egfr = input.match(EGFR)
  if (!egfr || Number(egfr[1]) > 200) return null
  if (!firstTurn) {
    return previousReply === FOLLOW_UPS.renal_status && egfr[0] === input && profile.diagnosis
      ? { egfr: Number(egfr[1]) }
      : null
  }

  const remaining = input.replace(EGFR, ' ').replace(RATIO, ' ').replace(/[,;\s]+/g, ' ').trim()
  const diagnosis = DIAGNOSES.get(remaining)
  if (!diagnosis) return null
  return {
    diagnosis,
    egfr: Number(egfr[1]),
    populationTags: diagnosis === 'Chronic kidney disease' ? ['chronic_kidney_disease'] : [],
  }
}

function followUpsAlreadyAsked(messages, text) {
  const asked = new Set()
  for (const [key, question] of Object.entries(FOLLOW_UPS)) {
    if (messages.slice(0, -1).some((m) => m.role === 'assistant' && m.content === question)) asked.add(key)
  }
  if (isQuantitativeUrineProteinUnavailable(text)) asked.add('urine_protein')
  return asked
}

export async function getTrialMatchTurn(
  { messages, profile, studies, llmOptions, requestMatches = false },
  generate = generateTrialMatchConversation
) {
  const current = sanitizePatientProfile(profile)
  const response = { conversationComplete: false, rankingPending: false, results: [], profile: current }
  if (!studies.length) return { ...response, reply: NO_STUDIES_REPLY }
  if (isConversationAlreadyComplete({ messages, completionReply: RESULTS_READY_REPLY })) {
    return { ...response, conversationComplete: true, reply: 'Start a new search to screen another patient.' }
  }
  if (isOffTopicConversation({ messages })) {
    return { ...response, reply: 'I can help find kidney studies. Share the diagnosis and eGFR, or the type of dialysis.' }
  }

  const text = getLastUserMessage(messages).content
  const userTurns = messages.filter((m) => m.role === 'user').length
  const labDetails = {
    urineProtein: parseUrineProteinProfileFromText(text, { defaultUnit: 'mg_per_mmol' }),
    ...parseUrineProteinSignalsFromText(text),
  }
  const shorthand = readShorthand({
    text,
    profile: current,
    firstTurn: userTurns === 1 && !hasRankableProfile(current),
    previousReply: messages.findLast((m) => m.role === 'assistant')?.content,
    urineProtein: labDetails.urineProtein,
  })
  const turn = shorthand
    ? { patientProfile: shorthand, readyForMatching: true }
    : await generate({
        currentProfile: mergePatientProfiles(current, labDetails),
        messages,
        trialCatalog: buildTrialCatalogForPrompt(studies, { includeDetail: false }),
        trialEligibilityCatalog: buildTrialEligibilityCatalogForPrompt(studies, {
          maxCriteriaPerStudy: 6,
          maxCriterionLength: 240,
        }),
      }, llmOptions)

  const next = mergePatientProfiles(current, turn.patientProfile, labDetails)
  response.profile = next
  const ready = shouldRankTrialMatches({
    profile: next,
    userTurns,
    maxUserTurns: MAX_USER_TURNS,
    readyForMatching: turn.readyForMatching,
    wantsImmediateRanking: requestMatches,
  })
  if (!hasRankableProfile(next)) return { ...response, reply: turn.assistantReply || NO_RESULTS_REPLY }

  const preview = buildRankingPendingReply(next)
  const onDialysis = next.dialysisStatus && next.dialysisStatus !== 'not_on_dialysis'
  if (!requestMatches && !onDialysis && userTurns < MAX_USER_TURNS) {
    const { rules } = prepareTrialRanking(studies, next, messages)
    const followUp = selectTrialMatchFollowUp({
      profile: next,
      rankedResults: rules.filter((row) => row.populationMatch),
      exhaustedFollowUps: followUpsAlreadyAsked(messages, text),
    })
    if (followUp) return { ...response, reply: FOLLOW_UPS[followUp], rankingPreview: preview }
  }
  if (ready) return { ...response, rankingPending: true, reply: preview }
  return { ...response, reply: turn.assistantReply || NO_RESULTS_REPLY }
}
