'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { glide } from './glide'
import { playScore } from './player'
import { buildScore } from './score'
import ScrollCue from './ScrollCue'
import { useStorm } from './stormContext'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** The button on the cover that plays the papers and carries the reader into the letter, a small
 *  player for the rest of the page, and the arrow that says to go on. */
export default function MusicBox() {
  const { papers, people, flash } = useStorm()
  const [month, setMonth] = useState(null)
  const [played, setPlayed] = useState(0)
  const [away, setAway] = useState(false)
  const [rested, setRested] = useState(false)
  const stop = useRef(null)
  const stopGlide = useRef(null)
  const button = useRef(null)
  const playing = month !== null

  const end = useCallback(() => {
    stop.current?.()
    stop.current = null
    stopGlide.current?.()
    setMonth(null)
    setPlayed(0)
  }, [])
  useEffect(() => end, [end])

  // The small player shows once the button on the cover has scrolled out of reach.
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setAway(!entry.isIntersecting))
    observer.observe(button.current)
    return () => observer.disconnect()
  }, [])

  // The page has stopped by itself, so say that there is more, until the reader takes over.
  useEffect(() => {
    if (!rested) return undefined
    const onScroll = () => setRested(false)
    window.addEventListener('scroll', onScroll, { passive: true, once: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [rested])

  function play() {
    setMonth({ year: papers[0].year, month: 1 })
    // The music is worked out only once somebody asks for it.
    stop.current = playScore(() => buildScore(papers, people.length), {
      onMonth: setMonth,
      onPaper: ({ paper }, count) => {
        flash(paper)
        setPlayed(count)
      },
      // At the end each of us sounds once more, alone, and lights the papers that are ours alone. The last note lights all.
      onPerson: ({ person }, count) => papers.forEach(({ team }, index) => {
        if (count === people.length) flash(index, 0.55)
        else if (team.length === 1 && team[0] === person) flash(index, 0.7)
      }),
      onEnd: end,
    })
    // A scroll event of the last step is still on its way when the glide comes to rest.
    stopGlide.current = glide(() => setTimeout(() => setRested(true), 150))
  }

  return (
    <div className="print:hidden">
      <div ref={button} className="mt-6 lg:mt-[3svh]">
        <button type="button" onClick={playing ? end : play} className="inline-flex min-h-12 cursor-pointer items-center gap-3 rounded-full bg-white px-6 text-[17px] font-semibold text-[#1b1038] transition hover:bg-[#ffe3b3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="currentColor" aria-hidden="true">
            {playing ? <path d="M3 3h10v10H3z" /> : <path d="M4 2.5v11L13.5 8z" />}
          </svg>
          {playing ? 'Stop the music' : 'Play it as a music box'}
        </button>
      </div>
      <p className="mt-4 text-pretty text-[17px] leading-relaxed text-[#ece6f7] sm:text-lg sm:leading-relaxed">
        <span className="sm:block">Each of us has our own musical note.</span>{' '}
        <span className="sm:block">When we publish together, our notes play together.</span>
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
      <ScrollCue rested={rested} />
    </div>
  )
}
