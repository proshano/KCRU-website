'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { growCrystals } from '@/lib/yearInReviewLetter'
import styles from '../letter.module.css'
import { createChimes } from './chimes'
import Crystal from './Crystal'
import { buildScore } from './score'
import { StormContext, useStorm } from './stormContext'
import { createStorm } from './stormEngine'

// What a browser takes for a press, which is what it asks for before it lets a page sound.
const PRESSES = ['mousedown', 'touchend', 'pointerup', 'click', 'keydown']

// American rules put a comma before the "and", as the rest of the site does.
const NAMES = new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' })

/**
 * The night the letter is set in. `storm` comes from `buildStorm`, and `photos` holds a
 * portrait for each of its people. The children are ordinary page sections that say where
 * the snow should gather (see stormEngine.js).
 */
export default function Storm({ storm, photos, className = '', children }) {
  const root = useRef(null)
  const canvas = useRef(null)
  const front = useRef(null)
  const dawn = useRef(null)
  const engine = useRef(null)
  const [caught, setCaught] = useState(null)
  const crystals = useMemo(() => growCrystals(storm), [storm])

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const quiet = () => PRESSES.forEach((press) => window.removeEventListener(press, chimes.unlock, true))
    const chimes = createChimes(() => buildScore(storm.papers, storm.people.length).notes, () => {
      quiet()
      // Hides the button that asks for the press.
      root.current?.setAttribute('data-sound', '')
    })
    PRESSES.forEach((press) => window.addEventListener(press, chimes.unlock, true))
    const created = createStorm({
      canvas: canvas.current,
      front: front.current,
      dawn: dawn.current,
      root: root.current,
      crystals: crystals.papers,
      papers: storm.papers,
      still,
      onCatch: setCaught,
      onTouch: (paper, pressed) => {
        created.flash(paper, 0.8)
        chimes.ring(storm.papers[paper].team, pressed)
      },
      onOne: chimes.show,
    })
    engine.current = created
    const onKey = (event) => {
      if (event.key === 'Escape') created.release()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      created.stop()
      quiet()
      chimes.stop()
      engine.current = null
    }
  }, [crystals, storm])

  const value = useMemo(() => ({
    ...storm,
    photos,
    crystals,
    flash: (index, amount) => engine.current?.flash(index, amount),
    choose: (person) => engine.current?.choose(person),
  }), [storm, photos, crystals])

  return (
    <StormContext.Provider value={value}>
      <div ref={root} className={`relative ${className}`}>
        <div className="absolute inset-0" aria-hidden="true">
          <div className={styles.sky}>
            <div ref={dawn} className={styles.dawn} />
            <canvas ref={canvas} />
          </div>
        </div>
        <div className="relative z-10">{children}</div>
        <div className={styles.front} aria-hidden="true">
          <canvas ref={front} />
        </div>
        <Caught caught={caught} onClose={() => engine.current?.release()} />
      </div>
    </StormContext.Provider>
  )
}

/** The card for the snowflake under the pointer. A click keeps it open. */
function Caught({ caught, onClose }) {
  const { papers, people } = useStorm()
  const [shown, setShown] = useState(null)
  useEffect(() => {
    if (caught) {
      setShown(caught)
      return undefined
    }
    const timer = setTimeout(() => setShown(null), 180)
    return () => clearTimeout(timer)
  }, [caught])

  const paper = shown ? papers[shown.paper] : null
  return (
    <div
      data-control
      aria-live={caught?.pinned ? 'polite' : 'off'}
      className={`fixed bottom-[calc(env(safe-area-inset-bottom)+1rem)] left-4 right-4 z-40 transition duration-300 print:hidden sm:bottom-6 sm:left-auto sm:right-6 sm:w-[27rem] ${
        caught ? 'opacity-100' : 'pointer-events-none translate-y-2 opacity-0'
      }`}
    >
      {paper && (
        <div className="flex items-center gap-4 rounded-2xl border border-white/15 bg-[#1a0f36]/95 p-4 pr-11 shadow-2xl backdrop-blur-md">
          <div className="h-[84px] w-[84px] shrink-0">
            <Crystal key={paper.id} paper={shown.paper} detail={256} className="h-full w-full" />
          </div>
          <div className="min-w-0 text-[13px] leading-snug text-[#c9bce2]">
            <a href={paper.href} target="_blank" rel="noopener noreferrer" className="line-clamp-4 text-[15px] font-semibold text-white hover:underline underline-offset-2">
              {paper.title}
            </a>
            <p className="mt-1.5">
              {[paper.journal, paper.year].filter(Boolean).join(', ')}
              <br />
              <span className="font-semibold text-[#ffd591]">{NAMES.format(paper.team.map((place) => people[place].name))}</span>
            </p>
          </div>
          {caught?.pinned && (
            <button type="button" onClick={onClose} aria-label="Close" className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full text-xl leading-none text-[#c9bce2] hover:bg-white/10 hover:text-white">
              ×
            </button>
          )}
        </div>
      )}
    </div>
  )
}
