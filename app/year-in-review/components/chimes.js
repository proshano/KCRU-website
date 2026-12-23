// The last snowflake as a set of chimes: touching the flake of a paper strikes the notes of
// the people on it, on the tines of the music box.
import { createOrchestra } from './player'

const GAP = 0.045 // seconds between flakes that a quick hand strikes at once
const LATE = 0.18 // a flake that would sound later than this after its touch stays silent
const ALONE = 12 // the keynote, for a paper with nobody of today on it
const RING_OUT = 4000 // milliseconds that the last notes have once the snowflake has gone

/**
 * `compose` returns the note of each person, and is called once. Browsers allow sound only
 * after a press somewhere on the page, so call `unlock` inside every press until `onUnlocked`
 * is called. The sound stays awake while the snowflake is on the screen, because waking it can
 * take longer than a touch.
 */
export function createChimes(compose, onUnlocked) {
  let notes = null
  let context = null
  let orchestra = null
  let unlocked = false
  let here = false
  let next = 0
  let last = -1
  let timer = null
  let sleep = null

  function strike(team) {
    // Without this an iPhone with its ringer switched off plays nothing.
    if (navigator.audioSession) navigator.audioSession.type = 'playback'
    const now = context.currentTime
    const at = Math.max(now, next)
    if (at - now > LATE) return
    next = at + GAP
    // A run of flakes is softer than one alone.
    const loud = (at - last < 0.2 ? 0.34 : 0.85) * Math.max(1, team.length) ** -0.25
    last = at
    const chord = team.length ? team.map((person) => notes[person]).sort((a, b) => a - b) : [ALONE]
    const roll = Math.min(0.05, 0.3 / chord.length)
    chord.forEach((note, i) => orchestra.play({ voice: 'tine', note, at: i * roll, loud }, at))
  }

  // Makes every sound ahead of the first touch, one at a time so that the snow keeps moving.
  function prepare() {
    clearTimeout(timer)
    notes ??= compose()
    if (!unlocked) return
    orchestra ??= createOrchestra(context)
    const left = [...new Set([...notes, ALONE])]
    const make = () => {
      orchestra.prepare({ voice: 'tine', note: left.pop() })
      if (left.length) timer = setTimeout(make, 0)
    }
    make()
  }

  function unlock() {
    if (unlocked) return
    context ??= new AudioContext()
    context.resume().then(() => {
      if (unlocked || context?.state !== 'running') return
      unlocked = true
      onUnlocked()
      if (here) prepare()
      else context.suspend()
    }, () => {}) // the page was closed first
  }

  return {
    unlock,
    /** Tells the chimes whether their snowflake is on the screen. */
    show(shown) {
      if (shown === here) return
      here = shown
      clearTimeout(sleep)
      if (!shown) {
        clearTimeout(timer)
        sleep = setTimeout(() => context?.suspend(), RING_OUT)
        return
      }
      if (unlocked) context.resume()
      // A press from before this page could listen for one.
      else if (navigator.userActivation?.hasBeenActive) unlock()
      timer = setTimeout(prepare, 200)
    },
    /** Strikes the notes of a paper's people. One that was `pressed` waits for the sound to wake. */
    ring(team, pressed) {
      if (!context) return
      const asked = performance.now()
      const play = () => {
        if (!unlocked || performance.now() - asked > (pressed ? 2000 : 250)) return
        if (!orchestra) prepare()
        strike(team)
      }
      if (context.state === 'running') play()
      else context.resume().then(play, () => {})
    },
    stop() {
      clearTimeout(timer)
      clearTimeout(sleep)
      context?.close()
      context = null
      unlocked = false
    },
  }
}
