'use client'

import { useEffect, useState } from 'react'
import styles from '../letter.module.css'

const PAUSE = 1600 // milliseconds without a scroll before the cue comes back

/**
 * The arrow at the bottom of the screen that says the letter goes on. It waits on the cover,
 * and returns when the reader pauses at a shape of the snow, where nothing shows that more
 * is below. `rested` shows it anywhere, until the next scroll.
 */
export default function ScrollCue({ rested }) {
  const [shown, setShown] = useState(true)
  const [begun, setBegun] = useState(false)

  useEffect(() => {
    let timer = null
    const look = () => setShown(Boolean(document.querySelector('[data-letter] [data-active]')))
    const onScroll = () => {
      const cover = window.scrollY < window.innerHeight * 0.12
      setBegun(!cover)
      setShown(cover)
      clearTimeout(timer)
      if (!cover) timer = setTimeout(look, PAUSE)
    }
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', onScroll)
    }
  }, [])

  // At a shape of the snow, on to the next part. In a text, not quite a screen, so no line is missed.
  function go() {
    const next = [...document.querySelectorAll('[data-letter] section')].find((section) => section.getBoundingClientRect().top > 8)
    const shape = document.querySelector('[data-letter] [data-active]')
    const top = shape && next ? next.getBoundingClientRect().top : window.innerHeight * 0.8
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollBy({ top, behavior: still ? 'instant' : 'smooth' })
  }

  const visible = shown || rested
  return (
    <div className={`${styles.cue} pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center pb-[calc(env(safe-area-inset-bottom)+0.5rem)] pt-7 transition-opacity print:hidden ${visible ? 'opacity-100 duration-700' : 'invisible opacity-0 duration-200'}`}>
      <button
        type="button"
        data-control
        onClick={go}
        className="pointer-events-auto flex min-h-12 cursor-pointer items-center gap-3 rounded-full px-5 text-[17px] font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
      >
        {begun ? 'Keep scrolling' : 'Scroll down'}
        <span className={`${styles.nudge} grid h-8 w-8 place-items-center rounded-full bg-[#ffd591] text-[#1b1038]`}>
          <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2.5v11M3.5 9 8 13.5 12.5 9" /></svg>
        </span>
      </button>
    </div>
  )
}
