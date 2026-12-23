'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { buildScore, playScore } from './score'
import { useStorm } from './stormContext'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

const PILL = 'inline-flex min-h-12 cursor-pointer items-center gap-3 rounded-full px-5 text-[15px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white'

/** The two things to do on the cover: hear the storm, or catch a flake of it. */
export default function MusicBox() {
  const { papers, people, flash, catchOne } = useStorm()
  const [month, setMonth] = useState(null)
  const [played, setPlayed] = useState(0)
  const [away, setAway] = useState(false)
  const stop = useRef(null)
  const buttons = useRef(null)
  const score = useMemo(() => buildScore(papers, people.length), [papers, people])
  const playing = month !== null

  const end = useCallback(() => {
    stop.current?.()
    stop.current = null
    setMonth(null)
    setPlayed(0)
  }, [])
  useEffect(() => end, [end])

  // The small player shows once the button on the cover has scrolled out of reach.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting))
    observer.observe(buttons.current)
    return () => observer.disconnect()
  }, [])

  function play() {
    setMonth(score.months[0])
    stop.current = playScore(score, {
      onMonth: setMonth,
      onPaper: (index, count) => {
        flash(index)
        setPlayed(count)
        if (count === papers.length) setTimeout(() => papers.forEach((_, each) => flash(each, 0.55)), 900)
      },
      onEnd: end,
    })
  }

  return (
    <div className="print:hidden">
      <div ref={buttons} className="mt-8 flex flex-wrap gap-3">
        <button type="button" onClick={playing ? end : play} className={`${PILL} bg-white text-[#1b1038] hover:bg-[#ffe3b3]`}>
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
            {playing ? <path d="M3 3h10v10H3z" /> : <path d="M4 2.5v11L13.5 8z" />}
          </svg>
          {playing ? 'Stop the music' : 'Play it as a music box'}
        </button>
        <button type="button" onClick={catchOne} className={`${PILL} border border-white/35 text-white hover:border-white hover:bg-white/10`}>
          Catch a snowflake
        </button>
      </div>
      <p className="mt-4 max-w-md text-[13px] leading-relaxed text-[#b7a9d3]">
        Each of us is a note. A paper we wrote together is a chord, and each bar is a month.
      </p>
      {playing && away && (
        <div data-control className="fixed left-1/2 top-4 z-50 flex w-[min(23rem,calc(100vw-2rem))] -translate-x-1/2 items-center gap-4 rounded-full border border-white/20 bg-[#1a0f36]/90 py-2 pl-5 pr-2 text-sm text-white shadow-2xl backdrop-blur-md">
          <span className="w-32 shrink-0 font-semibold">{MONTHS[month.month - 1]} {month.year}</span>
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-white/15">
            <span className="block h-full origin-left rounded-full bg-[#ffd591] transition-transform duration-200" style={{ transform: `scaleX(${played / papers.length})` }} />
          </span>
          <button type="button" onClick={end} aria-label="Stop the music" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-white/10 hover:bg-white/20">
            <svg viewBox="0 0 16 16" className="h-3 w-3" fill="currentColor" aria-hidden="true"><path d="M3 3h10v10H3z" /></svg>
          </button>
        </div>
      )}
    </div>
  )
}
