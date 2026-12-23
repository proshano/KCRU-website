// The papers as a music box. Each investigator is a note of a five-note scale, low to high
// by surname, so the places along a crystal's arm are also the notes. A paper sounds the
// notes of everyone on it, and a paper written together is a chord. A bar of the waltz is a
// month, and the key goes up at every new year.

const SCALE = [0, 2, 4, 7, 9]
const LIFTS = [0, 2, 5]
const STEPS = 12
export const BAR_SECONDS = 1.8
const STEP_SECONDS = BAR_SECONDS / STEPS

// The waltz under the tune, a chord for each month: a bass note and two above it, in
// semitones from the root. They are chosen to sit well under all five notes of the scale.
const C = [-12, -8, -5]
const AM = [-15, -12, -8]
const F = [-19, -12, -3]
const G = [-17, -10, -5]
const WALTZ = [C, C, AM, AM, F, F, G, G, C, AM, F, G]

const ROOT = 261.63

export function noteOf(place, lift = 0) {
  return ROOT * 2 ** (Math.floor(place / SCALE.length) + (SCALE[place % SCALE.length] + lift) / 12)
}

/**
 * When everything sounds, in seconds: `papers` as `{ at, index, notes }`, `waltz` as
 * `{ at, notes, bass }`, and `months` as `{ at, year, month }`. The papers of a month spread
 * over its bar by their day, and a busy month doubles up. `finale` plays everyone.
 */
export function buildScore(papers, people) {
  const first = papers[0]
  if (!first) return { papers: [], waltz: [], months: [], finale: null, seconds: 0 }
  const monthOf = ({ year, month }) => (year - first.year) * 12 + month - 1
  const bars = monthOf(papers.at(-1)) + 1
  const liftOf = (bar) => LIFTS[Math.min(LIFTS.length - 1, Math.floor(bar / 12))]
  const pitch = (semitones, bar) => ROOT * 2 ** ((semitones + liftOf(bar)) / 12)

  const byBar = Array.from({ length: bars }, () => [])
  papers.forEach((paper, index) => byBar[monthOf(paper)].push({ paper, index }))
  const score = { papers: [], waltz: [], months: [] }
  byBar.forEach((members, bar) => {
    const start = bar * BAR_SECONDS
    score.months.push({ at: start, year: first.year + Math.floor(bar / 12), month: (bar % 12) + 1 })
    const used = new Set()
    for (const { paper, index } of members) {
      let step = Math.min(STEPS - 1, Math.floor(((paper.day - 1) / 31) * STEPS))
      for (let tries = 0; used.has(step) && tries < STEPS; tries += 1) step = (step + 1) % STEPS
      used.add(step)
      score.papers.push({ at: start + step * STEP_SECONDS, index, notes: paper.team.map((place) => noteOf(place, liftOf(bar))) })
    }
    const [bass, ...upper] = WALTZ[bar % WALTZ.length].map((semitones) => pitch(semitones, bar))
    score.waltz.push({ at: start, notes: [bass], bass: true })
    for (const beat of [4, 8]) score.waltz.push({ at: start + beat * STEP_SECONDS, notes: upper, bass: false })
  })
  score.papers.sort((a, b) => a.at - b.at)

  const end = bars * BAR_SECONDS
  score.waltz.push({ at: end, notes: [pitch(C[0], bars - 1)], bass: true })
  score.finale = { at: end, notes: Array.from({ length: people }, (_, place) => noteOf(place, liftOf(bars - 1))) }
  score.seconds = end + 5
  return score
}

// A steel tine: the note, its octave, and two quick overtones that make the pluck. Each is
// `[times the note, loudness, seconds]`.
const TINE = [
  [1, 1, 1.9],
  [2, 0.22, 1],
  [4.07, 0.16, 0.3],
  [6.9, 0.06, 0.12],
]

function sound(context, output, { type = 'sine', frequency, at, loudness, attack, seconds }) {
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = type
  oscillator.frequency.value = frequency
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(loudness, at + attack)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
  oscillator.connect(gain).connect(output)
  oscillator.start(at)
  oscillator.stop(at + seconds + 0.02)
}

function pluck(context, output, note, at, loudness, length = 1) {
  for (const [ratio, level, seconds] of TINE) {
    if (note * ratio > 14000) continue
    sound(context, output, { frequency: note * ratio, at, loudness: loudness * level, attack: 0.004, seconds: seconds * length })
  }
}

// Connects the tines and the waltz to a quiet room and the speakers.
function openRoom(context) {
  const master = context.createGain()
  master.gain.value = 0.5
  const limiter = context.createDynamicsCompressor()
  limiter.threshold.value = -14
  limiter.ratio.value = 6
  master.connect(limiter).connect(context.destination)

  const length = Math.floor(context.sampleRate * 2.6)
  const echo = context.createBuffer(2, length, context.sampleRate)
  for (const channel of [0, 1]) {
    const data = echo.getChannelData(channel)
    for (let index = 0; index < length; index += 1) data[index] = (Math.random() * 2 - 1) * (1 - index / length) ** 3.2
  }
  const reverb = context.createConvolver()
  reverb.buffer = echo
  const wet = context.createGain()
  wet.gain.value = 0.32
  reverb.connect(wet).connect(master)

  const stage = context.createGain()
  stage.connect(master)
  stage.connect(reverb)
  return { master, stage }
}

// Puts what sounds from `from` up to `until` seconds into the score on the clock.
function schedule(context, stage, score, zero, from, until) {
  const due = ({ at }) => at >= from && at < until
  for (const { at, notes, bass } of score.waltz.filter(due)) {
    for (const note of notes) {
      sound(context, stage, { type: 'triangle', frequency: note, at: zero + at, loudness: bass ? 0.2 : 0.055, attack: 0.03, seconds: bass ? 1.5 : 0.5 })
    }
  }
  for (const { at, notes } of score.papers.filter(due)) {
    // A chord is strummed, as the comb of a music box would.
    notes.forEach((note, order) => pluck(context, stage, note, zero + at + order * 0.024, 0.3 / Math.sqrt(notes.length)))
  }
  if (score.finale && due(score.finale)) {
    score.finale.notes.forEach((note, order) => pluck(context, stage, note, zero + score.finale.at + order * 0.062, 0.15, 2))
  }
}

/** Plays a score. `onPaper(index, count)` follows the papers and `onMonth(month)` the bars in
 *  time with the sound, and `onEnd` comes after the last note. Returns a function that stops
 *  it early. */
export function playScore(score, { onPaper, onMonth, onEnd }) {
  const context = new (window.AudioContext || window.webkitAudioContext)()
  context.resume()
  const { master, stage } = openRoom(context)
  const zero = context.currentTime + 0.15
  let ready = 0
  let papers = 0
  let months = 0
  let frame = 0
  let timer = 0
  let over = false

  const fill = () => {
    const until = context.currentTime - zero + 1.6
    schedule(context, stage, score, zero, ready, until)
    ready = until
  }
  const halt = () => {
    over = true
    clearInterval(timer)
    cancelAnimationFrame(frame)
  }
  const follow = () => {
    const now = context.currentTime - zero
    for (; months < score.months.length && score.months[months].at <= now; months += 1) onMonth(score.months[months])
    for (; papers < score.papers.length && score.papers[papers].at <= now; papers += 1) onPaper(score.papers[papers].index, papers + 1)
    if (over) return
    if (now < score.seconds) {
      frame = requestAnimationFrame(follow)
      return
    }
    halt()
    context.close()
    onEnd()
  }
  fill()
  timer = setInterval(fill, 400)
  frame = requestAnimationFrame(follow)

  return () => {
    if (over) return
    halt()
    master.gain.setTargetAtTime(0, context.currentTime, 0.08)
    setTimeout(() => context.close(), 500)
  }
}

/** The whole score as sound, faster than it plays, to check how loud it is. */
export function renderScore(score, sampleRate = 44100) {
  const context = new OfflineAudioContext(2, Math.ceil((score.seconds + 0.5) * sampleRate), sampleRate)
  schedule(context, openRoom(context).stage, score, 0.1, 0, score.seconds)
  return context.startRendering()
}
