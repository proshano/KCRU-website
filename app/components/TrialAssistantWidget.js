'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { usePathname } from 'next/navigation'

const loadTrialAssistantPanel = () => import('./TrialAssistantPanel')
const TrialAssistantPanel = dynamic(loadTrialAssistantPanel, { ssr: false })

const AUTO_OPEN_PATHS = new Set([])
const HIDDEN_PATH_PREFIXES = [
  '/admin',
  '/login',
  '/protected',
  '/trials/manage',
  '/trials/approvals',
  '/updates/admin',
  '/under-construction',
]
const LAUNCHER_PULSE_SESSION_KEY = 'kcruTrialAssistantLauncherPulseDone'

function readLauncherPulseSuppressed() {
  if (typeof window === 'undefined') return true
  try {
    return sessionStorage.getItem(LAUNCHER_PULSE_SESSION_KEY) === '1'
  } catch {
    return true
  }
}

function writeLauncherPulseSuppressed() {
  try {
    sessionStorage.setItem(LAUNCHER_PULSE_SESSION_KEY, '1')
  } catch {
    /* ignore */
  }
}

function shouldHideWidget(pathname) {
  if (!pathname) return false
  return HIDDEN_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

function prewarmTrialAssistantPanel() {
  loadTrialAssistantPanel().catch(() => {})
}

function LauncherIcon({ className = 'h-6 w-6' }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="6" />
      <path d="m20 20-4.2-4.2" />
      <path d="M11 8.5v5" />
      <path d="M8.5 11h5" />
    </svg>
  )
}

export default function TrialAssistantWidget() {
  const pathname = usePathname()
  const shouldAutoOpenInitially = AUTO_OPEN_PATHS.has(pathname)
  const isHidden = shouldHideWidget(pathname)
  const launcherRef = useRef(null)
  const [hasActivated, setHasActivated] = useState(shouldAutoOpenInitially)
  const [isExpanded, setIsExpanded] = useState(shouldAutoOpenInitially)
  const [hasAutoOpened, setHasAutoOpened] = useState(shouldAutoOpenInitially)
  const [shouldFocusInput, setShouldFocusInput] = useState(false)
  const [launcherPulse, setLauncherPulse] = useState(false)

  useEffect(() => {
    if (hasAutoOpened || isHidden || !AUTO_OPEN_PATHS.has(pathname)) return
    setHasActivated(true)
    setIsExpanded(true)
    setHasAutoOpened(true)
  }, [hasAutoOpened, isHidden, pathname])

  useEffect(() => {
    if (isHidden || typeof window === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    if (readLauncherPulseSuppressed()) return
    setLauncherPulse(true)
  }, [isHidden])

  const handleInputFocused = useCallback(() => {
    setShouldFocusInput(false)
  }, [])

  const handleMinimize = useCallback(({ restoreFocus = true } = {}) => {
    setIsExpanded(false)
    setShouldFocusInput(false)
    if (restoreFocus && typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        launcherRef.current?.focus()
      })
    }
  }, [])

  function openAssistant() {
    writeLauncherPulseSuppressed()
    setLauncherPulse(false)
    setHasActivated(true)
    setIsExpanded(true)
    setShouldFocusInput(true)
  }

  function handleLauncherPulseEnd() {
    writeLauncherPulseSuppressed()
    setLauncherPulse(false)
  }

  if (isHidden && !hasActivated) {
    return null
  }

  return (
    <>
      {!isHidden && !isExpanded ? (
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] z-[60] flex justify-center [left:max(0.75rem,env(safe-area-inset-left))] [right:max(0.75rem,env(safe-area-inset-right))] sm:bottom-[calc(env(safe-area-inset-bottom)+1.5rem)] sm:left-auto sm:right-6 sm:justify-end">
          <button
            ref={launcherRef}
            type="button"
            onClick={openAssistant}
            onPointerEnter={prewarmTrialAssistantPanel}
            onFocus={prewarmTrialAssistantPanel}
            aria-haspopup="dialog"
            aria-expanded="false"
            className="relative flex w-full max-w-[18rem] min-h-[2.875rem] touch-manipulation items-center gap-[0.45rem] rounded-full border border-white/15 bg-purple px-3 py-[0.6125rem] text-left text-white shadow-lg transition duration-200 active:scale-[0.99] active:bg-purple/95 hover:bg-purple/90 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple/40 focus-visible:ring-offset-1 sm:w-auto sm:min-w-[22rem] sm:max-w-none sm:min-h-[2.8rem] sm:gap-[0.7rem] sm:px-[1.05rem] sm:py-[0.7rem]"
          >
            {launcherPulse ? (
              <span
                aria-hidden="true"
                onAnimationEnd={handleLauncherPulseEnd}
                className="pointer-events-none absolute inset-0 rounded-full bg-purple/35 opacity-60 motion-reduce:animate-none motion-reduce:opacity-0 animate-[ping_2.8s_cubic-bezier(0,0,0.2,1)_1]"
              />
            ) : null}
            <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-white/25" />
            <span className="relative flex min-w-0 flex-1 items-center gap-[0.45rem] sm:gap-[0.7rem]">
              <span className="flex h-[1.85rem] w-[1.85rem] shrink-0 items-center justify-center rounded-full bg-white/15 sm:h-[2.1rem] sm:w-[2.1rem]">
                <LauncherIcon className="h-[1rem] w-[1rem] sm:h-[1.225rem] sm:w-[1.225rem]" />
              </span>
              <span className="min-w-0 whitespace-nowrap text-[0.9rem] font-semibold leading-none tracking-[-0.01em] sm:text-base sm:leading-snug sm:tracking-normal">
                Find studies for your patients
              </span>
            </span>
          </button>
        </div>
      ) : null}
      {hasActivated ? (
        <TrialAssistantPanel
          isExpanded={isExpanded}
          isHidden={isHidden}
          shouldFocusInput={shouldFocusInput}
          onInputFocused={handleInputFocused}
          onMinimize={handleMinimize}
        />
      ) : null}
    </>
  )
}
