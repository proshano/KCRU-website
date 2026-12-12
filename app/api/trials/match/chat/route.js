import {
  MAX_MESSAGES,
  MAX_MESSAGE_LENGTH,
  buildTrialMatchResponse,
  prepareTrialMatchRequest,
} from '@/lib/trialMatchApi'
import { sanitizeTrialMatchMessages } from '@/lib/trialMatchRequest'
import { getTrialMatchTurn } from '@/lib/trialMatchTurn'

export async function POST(request) {
  const prepared = await prepareTrialMatchRequest(request, { label: 'trial-match-chat' })
  if (prepared.response) return prepared.response
  const { body, context } = prepared
  const messages = sanitizeTrialMatchMessages(body?.messages, {
    maxMessages: MAX_MESSAGES,
    maxMessageLength: MAX_MESSAGE_LENGTH,
  })
  if (messages.at(-1)?.role !== 'user') {
    return buildTrialMatchResponse({ ok: false, error: 'Provide a user message.' }, 400)
  }

  try {
    const turn = await getTrialMatchTurn({
      messages,
      profile: body.profile,
      requestMatches: body.requestMatches === true,
      studies: context.studies,
      llmOptions: { ...context.llmOptions, signal: request.signal },
    })
    return buildTrialMatchResponse({ ok: true, ...turn })
  } catch {
    return buildTrialMatchResponse(
      { ok: false, error: 'I couldn’t read those details just now. Please try again.' },
      503
    )
  }
}

export const dynamic = 'force-dynamic'
