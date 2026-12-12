import { useEffect, useRef, useState } from 'react'

const EMPTY_SEARCH = { messages: [], profile: {}, results: [] }
const REQUEST_TIMEOUT_MS = 35_000
// Stay clear of the server's 500 ms per-origin bucket, including fast local turns.
const REQUEST_GAP_MS = 600

async function postAssistantJson(path, { messages, profile }, controller) {
  const timer = setTimeout(() => controller.abort('timeout'), REQUEST_TIMEOUT_MS)
  try {
    const response = await fetch(`/api/trials/match/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: messages.slice(-12), profile }),
      signal: controller.signal,
    })
    // The hosting service may return HTML on a timeout.
    const data = await response.json().catch(() => null)
    if (!response.ok || !data?.ok) {
      throw new Error(data?.error || (response.status === 429
        ? 'Please wait a few minutes before trying again.'
        : 'The assistant is temporarily unavailable. Please try again.'))
    }
    return data
  } finally {
    clearTimeout(timer)
  }
}

function withReply(search, data) {
  return {
    messages: [...search.messages, { role: 'assistant', content: data.reply }],
    profile: data.profile || search.profile,
    results: (data.results || []).filter((row) => row.status === 'recruiting' && row.decision !== 'unlikely'),
    rankingPending: data.rankingPending,
    profileSummary: data.profileSummary,
    rankingPreview: data.rankingPreview,
  }
}

export default function useTrialAssistant() {
  const [search, setSearch] = useState(EMPTY_SEARCH)
  const [input, setInput] = useState('')
  const [stage, setStage] = useState('')
  const [error, setError] = useState('')
  const [editDraft, setEditDraft] = useState(null)
  const active = useRef(null)
  const lastRequest = useRef(0)

  useEffect(() => () => active.current?.abort(), [])

  function reset() {
    active.current?.abort()
    active.current = null
    setSearch(EMPTY_SEARCH)
    setError('')
    setStage('')
    setInput('')
    setEditDraft(null)
  }

  async function run(next, rankOnly = false) {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller

    async function request(path, state) {
      const remaining = lastRequest.current + REQUEST_GAP_MS - Date.now()
      if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining))
      controller.signal.throwIfAborted()
      lastRequest.current = Date.now()
      const data = await postAssistantJson(path, state, controller)
      controller.signal.throwIfAborted()
      return withReply(state, data)
    }

    setEditDraft(null)
    setError('')
    setSearch(next)
    let waitingForChat = !rankOnly
    try {
      let pending = next
      if (waitingForChat) {
        setStage('chat')
        pending = await request('chat', next)
        if (active.current !== controller) return
        setSearch(pending)
        setInput('')
        waitingForChat = false
      }
      if (pending.rankingPending) {
        setStage('ranking')
        const ranked = await request('rank', pending)
        if (active.current === controller) setSearch(ranked)
      }
    } catch (err) {
      if (active.current !== controller) return
      // Restore the unsent text without appending a duplicate turn. A ranking
      // failure keeps the acknowledged profile and only retries the second call.
      if (waitingForChat) {
        setSearch(search)
        if (editDraft) setEditDraft(next.messages)
      }
      if (controller.signal.reason === 'timeout') {
        setError('The assistant took too long to respond. Please try again.')
      } else if (!controller.signal.aborted) {
        setError(err instanceof TypeError ? 'Check your connection and try again.' : err.message)
      }
    } finally {
      if (active.current === controller) {
        active.current = null
        setStage('')
      }
    }
  }

  function submit() {
    if (!input.trim()) return
    run({ ...search, messages: [...search.messages, { role: 'user', content: input.trim() }] })
  }

  function rankNow() {
    if (search.rankingPending) return run(search, true)
    if (!search.rankingPreview || input.trim()) return
    run(withReply(search, { reply: search.rankingPreview, rankingPending: true }), true)
  }

  // Re-extract from the edited history without any previously inferred fields.
  // Preserve the prompts so that answers such as "42" retain their context.
  function revise(messages) {
    run({ ...EMPTY_SEARCH, messages })
  }

  return {
    search, input, setInput, stage, error, editDraft,
    startEdit: () => { setError(''); setEditDraft(search.messages) },
    cancelEdit: () => { setError(''); setEditDraft(null) },
    submit, rankNow, revise, reset, stop: () => active.current?.abort(),
  }
}
