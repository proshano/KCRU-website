'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'

import TrialAssistantResults, { StudyListLink } from './TrialAssistantResults'
import useTrialAssistant from './useTrialAssistant'
import useTrialDictation from './useTrialDictation'

const MAX_INPUT_LENGTH = 600
const EXAMPLES = ['IgA nephropathy, eGFR 40, ACR 45', 'On peritoneal dialysis', 'CKD stage 4, eGFR 22, diabetes']
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple'
const ACTION = `min-h-11 rounded-xl px-4 text-sm font-semibold transition active:scale-[0.98] ${FOCUS}`
const PRIMARY = `${ACTION} bg-purple text-white hover:bg-purple/90`
const SECONDARY = `${ACTION} border border-gray-200 bg-white text-purple hover:bg-purple/5`
const HEADER_ACTION = 'inline-flex h-11 min-w-11 items-center justify-center gap-2 rounded-xl transition hover:bg-white/15 active:bg-white/20 focus-visible:outline-white'

function Icon({ name, className = 'h-5 w-5' }) {
  const paths = {
    minimize: 'M5 12h14',
    reset: 'M3 4v6h6M3.5 10a9 9 0 1 1 1.2 7',
    insert: 'M6 17V6h11M6 6l12 12',
    send: 'M12 20V4M5 11l7-7 7 7',
    edit: 'M14 5l5 5M4 20l5-1 12-12a2 2 0 0 0 0-3l-1-1a2 2 0 0 0-3 0L5 15z',
    mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6',
    lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 15v2',
    search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zm-2 5 6 6M7 10h6m-3-3v6',
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  )
}

function Welcome({ onChoose, showExamples }) {
  return (
    <div className="px-2 pt-4">
      <h3 className="text-2xl font-bold leading-tight tracking-tight text-gray-950">Find recruiting studies</h3>
      <p className="mt-2 text-[15px] leading-relaxed text-gray-700">
        Start with the kidney diagnosis and eGFR, or tell me which type of dialysis the patient receives.
      </p>
      {showExamples && (
        <div className="mt-6 space-y-2">
          <p className="pb-1 text-sm font-semibold text-gray-600">Choose an example to edit</p>
          {EXAMPLES.map((text) => (
            <button
              key={text}
              type="button"
              onClick={() => onChoose(text)}
              className={`flex min-h-12 w-full items-center justify-between gap-2 rounded-xl border border-purple/15 bg-purple/[0.03] px-4 py-2 text-left text-sm font-medium leading-relaxed text-purple transition hover:border-purple/40 hover:bg-purple/[0.06] active:bg-purple/10 ${FOCUS}`}
            >
              {text}<Icon name="insert" className="h-4 w-4 shrink-0" />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function Progress({ stage, onStop }) {
  const [showHint, setShowHint] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setShowHint(true), 4000)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div className="flex items-center justify-between gap-2">
      <div role="status" className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-medium text-purple">
          <span className="h-4 w-4 shrink-0 rounded-full border-2 border-purple/20 border-t-purple motion-safe:animate-spin" aria-hidden="true" />
          {stage === 'ranking' ? 'Comparing recruiting studies…' : 'Reading your details…'}
        </p>
        {showHint && <p className="mt-1 text-xs text-gray-600">You can minimize this window while you wait.</p>}
      </div>
      <button type="button" onClick={onStop} className={SECONDARY}>Stop</button>
    </div>
  )
}

function EditDetails({ messages, onSave, onCancel }) {
  const latest = messages.findLastIndex((message) => message.role === 'user')
  const history = messages.slice(0, latest + 1)
  function save(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const edited = history.map((message, index) => {
      if (message.role !== 'user') return message
      return { role: 'user', content: fields.get(String(index)).trim() }
    })
    const blank = edited.findIndex((m) => !m.content)
    if (blank !== -1) {
      const field = event.currentTarget.elements.namedItem(String(blank))
      field.setCustomValidity('Enter a detail or cancel the edit.')
      field.reportValidity()
      return
    }
    onSave(edited)
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <h3 className="text-lg font-bold">Edit patient details</h3>
      {history.map((message, index) => message.role === 'user' && (
        <label key={index} className="block space-y-2 text-sm font-medium text-gray-700">
          <span>{history[index - 1]?.content || 'Patient details'}</span>
          <textarea
            name={String(index)}
            defaultValue={message.content}
            onChange={(event) => event.currentTarget.setCustomValidity('')}
            rows={index ? 2 : 4}
            required
            maxLength={MAX_INPUT_LENGTH}
            autoComplete="off"
            className={`block w-full resize-y rounded-xl border border-gray-300 p-4 text-base leading-relaxed ${FOCUS}`}
          />
        </label>
      ))}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={onCancel} className={SECONDARY}>Cancel</button>
        <button type="submit" className={PRIMARY}>Update search</button>
      </div>
    </form>
  )
}

function readViewport() {
  const viewport = window.visualViewport
  const height = viewport?.height ?? window.innerHeight
  return {
    height: Math.round(height),
    bottom: Math.max(0, Math.round(window.innerHeight - height - (viewport?.offsetTop ?? 0))),
    mobile: window.innerWidth < 640,
  }
}

function useFloatingViewport(visible) {
  const [viewport, setViewport] = useState(readViewport)
  useLayoutEffect(() => {
    if (!visible) return
    function update() {
      const next = readViewport()
      setViewport((prev) => prev.height === next.height && prev.bottom === next.bottom && prev.mobile === next.mobile ? prev : next)
    }
    update()
    const visual = window.visualViewport
    visual?.addEventListener('resize', update)
    visual?.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    return () => {
      visual?.removeEventListener('resize', update)
      visual?.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [visible])
  return viewport
}

export default function TrialAssistantPanel({ isExpanded, isHidden, onMinimize, onActivity }) {
  const pathname = usePathname()
  const lastPath = useRef(pathname)
  const dialog = useRef(null)
  const inputRef = useRef(null)
  const log = useRef(null)
  const lastTurn = useRef(null)
  const visible = isExpanded && !isHidden
  const { height, bottom, mobile } = useFloatingViewport(visible)
  const {
    search, input, setInput, error, stage, editDraft, startEdit, cancelEdit,
    submit, revise, reset, rankNow, stop,
  } = useTrialAssistant()
  const voice = useTrialDictation({ visible, input, setInput, maxLength: MAX_INPUT_LENGTH })
  const { messages, results, rankingPreview, rankingPending } = search
  const hasResults = results.length > 0
  const canEdit = !stage && (hasResults || rankingPending)
  const editing = Boolean(editDraft)
  const hasStarted = messages.length > 0 || Boolean(input)
  const alert = error || voice.error
  const compact = height < 470

  useEffect(() => {
    onActivity(stage ? 'searching' : hasResults ? 'results' : hasStarted ? 'started' : '')
  }, [onActivity, stage, hasResults, hasStarted])

  useEffect(() => {
    if (lastPath.current !== pathname && mobile && isExpanded) onMinimize({ restoreFocus: false })
    lastPath.current = pathname
  }, [pathname, mobile, isExpanded, onMinimize])

  useLayoutEffect(() => {
    if (!visible) return
    const panel = dialog.current
    const priorOverflow = document.body.style.overflow
    if (mobile) {
      panel.showModal()
      document.body.style.overflow = 'hidden'
    } else {
      panel.show()
    }
    // On touch screens let people read the examples before raising the keyboard.
    const target = !mobile && inputRef.current ? inputRef.current : log.current
    target.focus({ preventScroll: true })
    return () => {
      panel.close()
      if (mobile) document.body.style.overflow = priorOverflow
    }
  }, [visible, mobile])

  useLayoutEffect(() => {
    if (editing) {
      lastTurn.current = null
      return
    }
    if (!visible || lastTurn.current === search) return
    lastTurn.current = search
    const node = log.current
    const resultHeader = node.querySelector('section')
    node.scrollTop = resultHeader ? resultHeader.offsetTop - 8 : messages.length ? node.scrollHeight : 0
  }, [visible, search, messages.length, editing])

  useLayoutEffect(() => {
    if (!visible) return
    if (!mobile && document.activeElement !== document.body && !dialog.current.contains(document.activeElement)) return
    if (editing) {
      log.current.scrollTop = 0
      log.current.querySelector('textarea')?.focus({ preventScroll: true })
    } else if (stage || canEdit) {
      log.current.focus({ preventScroll: true })
    } else if (!mobile) {
      inputRef.current?.focus({ preventScroll: true })
    }
  }, [editing, stage, canEdit, visible, mobile])

  function newSearch() {
    voice.stop()
    reset()
    if (!mobile) requestAnimationFrame(() => inputRef.current?.focus())
  }

  function send(event) {
    event.preventDefault()
    if (!input.trim() || stage) return
    voice.stop()
    submit()
  }

  function navigate() {
    onMinimize({ restoreFocus: false })
  }

  const style = {
    bottom: mobile ? bottom : `calc(${bottom + 24}px + env(safe-area-inset-bottom))`,
    height: mobile ? height : `min(42rem, ${Math.max(0, height - 48)}px)`,
  }

  return (
    <dialog
      ref={dialog}
      id="trial-assistant-panel"
      aria-labelledby="trial-assistant-title"
      onCancel={(event) => { event.preventDefault(); onMinimize() }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
        event.preventDefault()
        if (editing) cancelEdit()
        else onMinimize()
      }}
      className="fixed inset-auto right-0 z-[60] m-0 max-h-none w-full max-w-none flex-col overflow-hidden border-0 bg-white p-0 text-gray-900 shadow-2xl backdrop:bg-black/20 open:flex sm:right-6 sm:w-[27rem] sm:rounded-3xl sm:ring-1 sm:ring-black/10"
      style={style}
    >
      <div className="shrink-0 bg-purple text-white" style={mobile ? { paddingTop: 'env(safe-area-inset-top)' } : undefined}>
        <div className={`flex items-center gap-2 pl-4 pr-2 ${compact ? 'py-1' : 'py-2'}`}>
          <Icon name="search" className="h-6 w-6 shrink-0" />
          <h2 id="trial-assistant-title" className="text-base font-bold tracking-tight">Trial assistant</h2>
          <span className="rounded-md bg-white/15 px-2 py-1 text-xs font-semibold">Beta</span>
          <div className="ml-auto flex items-center">
            {!hasResults && (messages.length || input || voice.listening) ? (
              <button type="button" onClick={newSearch} aria-label="Reset search" title="Reset search" className={HEADER_ACTION}>
                <Icon name="reset" />
              </button>
            ) : null}
            <button type="button" onClick={() => onMinimize()} aria-label="Minimize trial assistant" title="Minimize" className={HEADER_ACTION}>
              <Icon name="minimize" className="h-6 w-6" />
            </button>
          </div>
        </div>
      </div>

      <div ref={log} tabIndex={-1} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 outline-none [overflow-wrap:anywhere]">
        {editing ? (
          <EditDetails messages={editDraft} onSave={revise} onCancel={cancelEdit} />
        ) : !messages.length ? (
          <Welcome
            showExamples={!input && !voice.listening}
            onChoose={(example) => { setInput(example); inputRef.current.focus() }}
          />
        ) : (
          <div role="log" aria-label="Trial search conversation" aria-live="polite" aria-relevant="additions" className="space-y-4">
            {messages.map((message, index) => {
              if (hasResults && index === messages.length - 1) return null
              const user = message.role === 'user'
              return (
                <p
                  key={index}
                  className={`w-fit max-w-[94%] whitespace-pre-wrap rounded-2xl px-4 py-2 text-[15px] leading-relaxed ${
                    user ? 'ml-auto rounded-br-sm bg-purple text-white' : 'rounded-bl-sm bg-gray-100 text-gray-800'
                  }`}
                >
                  <span className="sr-only">{user ? 'You' : 'Trial assistant'}. </span>
                  {message.content}
                </p>
              )
            })}
            {hasResults && <TrialAssistantResults results={results} profileSummary={search.profileSummary} onNavigate={navigate} />}
            {rankingPreview && !stage && !input.trim() && (
              <button type="button" onClick={rankNow} className={SECONDARY}>Show studies with these details</button>
            )}
            {!hasResults && !stage && !rankingPreview && !rankingPending && !error && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                {search.profileSummary && !input && (
                  <button type="button" onClick={startEdit} className={SECONDARY}>Edit details</button>
                )}
                <StudyListLink onNavigate={navigate} />
              </div>
            )}
          </div>
        )}
      </div>

      <div
        className={`shrink-0 border-t border-gray-100 bg-white px-4 ${compact ? 'py-1' : 'py-2'}`}
        style={mobile ? { paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' } : undefined}
      >
        {alert && (
          <div className="flex items-center justify-between gap-2">
            <p role="alert" className="text-sm font-medium text-red-800">{alert}</p>
            <div className="shrink-0"><StudyListLink onNavigate={navigate} /></div>
          </div>
        )}
        {stage ? (
          <Progress stage={stage} onStop={stop} />
        ) : canEdit && !editing ? (
          <div className="flex flex-wrap justify-between gap-2">
            <button type="button" onClick={startEdit} className={`${SECONDARY} inline-flex items-center gap-2`}>
              <Icon name="edit" className="h-4 w-4" /> Edit details
            </button>
            {hasResults ? (
              <button type="button" onClick={newSearch} className={PRIMARY}>New patient</button>
            ) : (
              <button type="button" onClick={rankNow} className={PRIMARY}>{error ? 'Retry ranking' : 'Resume search'}</button>
            )}
          </div>
        ) : !editing ? (
          <form onSubmit={send}>
            <div className="flex items-end gap-1 rounded-2xl border border-gray-300 bg-white p-1 focus-within:border-purple focus-within:ring-2 focus-within:ring-purple/15">
              <label htmlFor="trial-assistant-input" className="sr-only">Non-identifying patient details</label>
              <textarea
                id="trial-assistant-input"
                ref={inputRef}
                aria-describedby="trial-assistant-help"
                autoComplete="off"
                value={input}
                maxLength={MAX_INPUT_LENGTH}
                onChange={(event) => { voice.stop(); setInput(event.target.value) }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
                  event.preventDefault()
                  event.currentTarget.form.requestSubmit()
                }}
                rows={compact ? 1 : 2}
                placeholder={messages.length ? 'Add details…' : 'Enter patient details…'}
                className="min-h-11 min-w-0 flex-1 resize-none rounded-xl bg-white px-2 py-2 text-base leading-relaxed text-gray-900 outline-none placeholder:text-gray-500"
              />
              {voice.available && (
                <button
                  type="button"
                  onClick={voice.toggle}
                  aria-label={voice.listening ? 'Stop voice input' : 'Start voice input'}
                  title={voice.listening ? 'Stop dictation' : 'Dictate with microphone'}
                  aria-pressed={voice.listening}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl active:scale-95 ${FOCUS} ${voice.listening ? 'bg-red-50 text-red-800 hover:bg-red-100' : 'text-gray-600 hover:bg-gray-100'}`}
                >
                  <Icon name="mic" />
                </button>
              )}
              <button
                type="submit"
                disabled={!input.trim()}
                aria-label={error ? 'Retry message' : 'Send message'}
                title={error ? 'Retry message' : 'Send message'}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-purple text-white transition hover:bg-purple/90 active:scale-95 disabled:bg-gray-100 disabled:text-gray-500 ${FOCUS}`}
              >
                <Icon name={error ? 'reset' : 'send'} />
              </button>
            </div>
            {voice.listening && <p role="status" className="pt-1 text-sm text-red-800">Listening… Check the text before sending.</p>}
            {input.length >= MAX_INPUT_LENGTH - 60 && (
              <p role="status" className="pt-1 text-right text-xs text-gray-600">{MAX_INPUT_LENGTH - input.length} characters left</p>
            )}
          </form>
        ) : null}
        {((!canEdit && !stage) || editing) && (
          <p id="trial-assistant-help" className="flex items-center justify-center gap-1 pt-2 text-xs leading-relaxed text-gray-600">
            <Icon name="lock" className="h-4 w-4 shrink-0" /> No names, birth dates, contact details or IDs.
          </p>
        )}
      </div>
    </dialog>
  )
}
