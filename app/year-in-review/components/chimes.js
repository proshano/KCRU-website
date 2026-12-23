// The last snowflake as a set of chimes: touching the flake of a paper strikes the notes of
// the people on it, on the tines of the music box.
import { createOrchestra } from './player'

const GAP = 0.045 // seconds between flakes that a quick hand strikes at once
const LATE = 0.18 // a flake that would sound later than this after its touch stays silent
const ALONE = 12 // the keynote, for a paper with nobody of today on it
const REST = 8000 // milliseconds of silence after which the sound is switched off

/** `compose` returns the note of each person, and is called once. */
export function createChimes(compose) {
  let notes = null
  let context = null
  let orchestra = null
  let next = 0
  let last = -1
  let timer = null

  function strike(team) {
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

  return {
    /** Works out the notes ahead of the first touch. */
    prepare() {
      notes ??= compose()
    },
    /** Browsers allow sound only after a press somewhere on the page. Until then this does nothing. */
    ring(team, { pressed = false } = {}) {
      if (!context && !pressed && !navigator.userActivation?.hasBeenActive) return
      notes ??= compose()
      if (!context) {
        // Without this an iPhone with its ringer switched off plays nothing.
        if (navigator.audioSession) navigator.audioSession.type = 'playback'
        context = new AudioContext()
        orchestra = createOrchestra(context)
      }
      clearTimeout(timer)
      timer = setTimeout(() => context.suspend(), REST)
      if (context.state === 'running') strike(team)
      else {
        const asked = performance.now()
        context.resume().then(() => { if (performance.now() - asked < 400) strike(team) })
      }
    },
    stop() {
      clearTimeout(timer)
      context?.close()
      context = null
    },
  }
}
