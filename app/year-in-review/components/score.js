// Turns the list of papers into music. Pure: the same papers always give the same score, and nothing here makes a sound.
//
// The music box plays the papers and, at the very end, each person once. It has no other notes. Each person has one tine,
// each paper strikes the tines of the people on it, and each month is a bar. The tune, the chords, and the parts of the
// strings and the harp are written in carol.js. What is worked out here is where in its bar each paper falls, so that the
// papers strike as much of the tune as their order allows and keep time while they do it.
import { AMEN, OPENING, RUN_UP, TICKS, versesFor } from './carol.js'
import { handOutNotes, nameOf, placesFor, sings } from './comb.js'

const BAR_SECONDS = 2.28
const FIRST_BAR = 1.35

/** How much longer a bar takes when it is full. The players broaden with it, which makes a run sound like an arrival. */
const broadening = (count) => Math.min(0.34, 0.026 * Math.max(0, count - 12))

/** What a line costs the ear: wide leaps and, in a run, the same note twice. In a run every second note should also be near the last, so that two calm lines cross instead of one that jumps. */
function roughness(line, run) {
  let cost = 0
  line.forEach((note, i) => {
    if (i > 0) cost += 0.05 * Math.max(0, Math.abs(note - line[i - 1]) - 4) + (run && note === line[i - 1] ? 1.6 : 0)
    if (i > 1) cost += 0.035 * Math.min(12, Math.abs(note - line[i - 2]))
  })
  return cost
}

/**
 * Sets the papers of one month in their bar, in order of date, and returns where each one falls. A paper is worth most
 * on a note of the tune that it can sing. Otherwise it prefers a beat to an eighth, and an eighth to a sixteenth. In a
 * full month the papers run in even notes. `ticks` is how much of the bar they may use.
 */
export function setMonth(papers, tune, chord, notes, ticks = TICKS) {
  const count = papers.length
  if (!count) return []
  const places = placesFor(count, ticks)
  const run = places.length > 1 && places[1] < 2
  const tuneAt = places.map((tick) => tune.find((note) => Math.abs(note.at - tick) < 0.01))
  const inChord = new Set(chord.flat().map(nameOf))
  const topOf = ({ team }) => Math.max(...team.map((person) => notes[person]))
  const worth = new Map(papers.map((paper) => {
    const fits = 0.4 + (0.6 * paper.team.filter((person) => inChord.has(nameOf(notes[person]))).length) / Math.max(1, paper.team.length)
    return [paper, places.map((tick, p) => {
      const sung = tuneAt[p] ? sings(paper.team, notes, tuneAt[p].note) : 0
      if (sung) return 1.5 + 1.5 * sung + (topOf(paper) === tuneAt[p].note + 12 ? 0.4 : 0)
      if (tuneAt[p] || tick % 8 === 0) return 0.5 * fits
      if (tick % 4 === 0) return 0.25 * fits
      return run ? 0 : -0.75 * fits
    })]
  }))
  // A sixteenth on its own limps. It needs another paper right before or right after it.
  const LIMP = 1.4
  const limps = places.map((tick) => !run && tick % 4 !== 0)

  // The best places for the papers in one given order. Each paper in turn is tried at every place, on top of the best
  // way to set those before it. There are two answers for every place, the second for a sixteenth still on its own.
  function place(order) {
    const spare = places.length - count
    const best = order.map(() => new Float64Array(places.length * 2).fill(-Infinity))
    const from = order.map(() => new Int16Array(places.length * 2))
    for (let p = 0; p <= spare; p += 1) best[0][p * 2 + (limps[p] ? 1 : 0)] = worth.get(order[0])[p] - 0.01 * p
    for (let i = 1; i < count; i += 1) {
      const rolls = Math.ceil(order[i - 1].team.length / 4) // sixteenths that the chord before needs to roll
      for (let p = i; p <= spare + i; p += 1) {
        for (let q = i - 1; q < p; q += 1) {
          const next = p - q === 1
          // A run may rest after a note of the tune, and hardly anywhere else.
          const rest = run && !next ? (tuneAt[q] ? 0.1 : 0.7) : 0
          const crowd = 1.5 * Math.max(0, rolls - (places[p] - places[q]) / 2)
          const state = p * 2 + (limps[p] && !next ? 1 : 0)
          for (const alone of [0, 1]) {
            const value = best[i - 1][q * 2 + alone] + worth.get(order[i])[p] - rest - crowd - (alone && !next ? LIMP : 0)
            if (value > best[i][state]) {
              best[i][state] = value
              from[i][state] = q * 2 + alone
            }
          }
        }
      }
    }
    const last = best[count - 1].map((value, state) => value - (state % 2 ? LIMP : 0))
    const value = Math.max(...last)
    let state = last.indexOf(value)
    const at = []
    for (let i = count - 1; i >= 0; i -= 1) {
      at[i] = places[state >> 1]
      state = from[i][state]
    }
    // A paper is a rest when nobody of today is on it.
    const line = order.filter(({ team }) => team.length).map(topOf)
    return { order, at, value: value - roughness(line, run) }
  }

  // Papers of one day may change places. Try every exchange of two and every move of one until nothing helps.
  let now = place(papers)
  for (let better = true; better;) {
    better = false
    const attempt = (change) => {
      const order = [...now.order]
      change(order)
      const then = place(order)
      if (then.value > now.value + 1e-9) {
        now = then
        better = true
      }
    }
    for (let a = 0; a < count; a += 1) {
      for (let b = a + 1; b < count && now.order[b].day === now.order[a].day; b += 1) {
        attempt((order) => { [order[a], order[b]] = [order[b], order[a]] })
        attempt((order) => { order.splice(b, 0, ...order.splice(a, 1)) })
        attempt((order) => { order.splice(a, 0, ...order.splice(b, 1)) })
      }
    }
  }
  return now.order.map((paper, i) => {
    const note = tune.find(({ at }) => Math.abs(at - now.at[i]) < 0.01)
    return { paper, tick: now.at[i], run, tune: note?.note ?? null }
  })
}

/**
 * The whole piece, in seconds. `events` is everything that sounds. `papers` says when each paper is heard, `months` when
 * each bar starts, and `finale` when each person sounds alone at the end. `notes` is the note of each person.
 */
export function buildScore(papers, people) {
  if (!papers.length) return { papers: [], months: [], finale: [], events: [], notes: [], seconds: 0 }
  const dated = papers.map((paper, index) => ({ ...paper, index }))
    .sort((a, b) => a.year - b.year || a.month - b.month || a.day - b.day || a.index - b.index)
  const first = dated[0].year
  const bars = versesFor(dated.at(-1).year - first + 1)
    .flatMap((verse) => verse.tune.map((tune, bar) => ({ verse, bar, tune, chord: verse.chords[bar], papers: [] })))
  dated.forEach((paper) => bars[(paper.year - first) * 12 + paper.month - 1].papers.push(paper))
  const end = bars.length - 1

  const notes = handOutNotes(dated, bars.map((bar) => bar.papers), bars.map((bar) => bar.tune), people)
  let start = FIRST_BAR
  bars.forEach((bar, b) => {
    // The last bar keeps its end clear, so that the last papers can ring.
    bar.placed = setMonth(bar.papers, bar.tune, bar.chord, notes, b === end ? 20 : TICKS)
    // The leading note rubs against the keynote. When a paper strikes the keynote beside it, the chord does without.
    const rubs = bar.placed.some(({ paper, tick }) => tick >= 14 && paper.team.some((person) => nameOf(notes[person]) === 0))
    if (rubs) bar.chord = bar.chord.map((voice) => (voice.length > 1 ? voice.filter((note) => nameOf(note) !== 11) : voice))
    bar.start = start
    bar.seconds = BAR_SECONDS * (1 + (bar.verse.wait[bar.bar + 1] || 0) + broadening(bar.papers.length))
    start += bar.seconds
  })
  const time = (b, tick) => bars[b].start + (bars[b].seconds * tick) / TICKS
  // Every line of four bars leans toward its third bar. The last two bars of all let go.
  const strength = (b, tick) => {
    const { verse, bar } = bars[b]
    const along = ((bar % 4) + tick / TICKS) / 4
    const letGo = { [end]: 0.74, [end - 1]: 0.92 }[b] || 1
    return verse.loud[Math.floor(bar / 4)] * (0.92 + 0.16 * Math.sin(Math.PI * along ** 1.3)) * letGo
  }

  const events = []
  const add = (at, voice, note, loud, more) => events.push({ at, voice, note, loud, ...more })
  const piece = { bars, end, notes, time, strength, add }
  const heard = addPapers(piece)
  addTune(piece)
  addChords(piece)
  addHarp(piece)
  const finale = addFinale(piece, start + 0.2)
  return {
    papers: heard,
    months: bars.map((bar, b) => ({ at: bar.start, year: first + Math.floor(b / 12), month: (b % 12) + 1 })),
    finale,
    events: events.sort((a, b) => a.at - b.at),
    notes,
    seconds: finale.at(-1).at + 7,
  }
}

/** The music box. The people on a paper are rolled from the lowest tine to the highest, as the teeth of a comb would be. */
function addPapers({ bars, notes, time, strength, add }) {
  const struck = []
  return bars.flatMap(({ placed }, b) => placed.map(({ paper, tick, run, tune }) => {
    const at = time(b, tick)
    const team = [...paper.team].sort((x, y) => notes[x] - notes[y])
    const roll = Math.min(0.03, 0.24 / team.length)
    // Off the tune the box is soft: a glint on the beats, a murmur in a run, which swells in the middle of its bar.
    let soft = 0.27
    if (tune !== null) soft = 0.4
    else if (run) soft = 0.24 + 0.1 * Math.sin((Math.PI * tick) / TICKS)
    else if (tick % 8 === 0) soft = 0.44
    else if (tick % 4 === 0) soft = 0.37
    team.forEach((person, i) => {
      const note = notes[person]
      const sung = tune !== null && nameOf(note - tune) === 0
      // A tine struck again at once is softer, like an echo, so that the ear follows what moves around it.
      const echo = at - (struck[person] ?? -1) < 0.6 ? 0.72 : 1
      struck[person] = at
      const loud = sung ? (note === tune + 12 ? 1 : 0.7) : soft * echo
      add(at + i * roll, 'tine', note, strength(b, tick) * loud * team.length ** -0.25, { paper: paper.index, person, sung })
    })
    return { at, paper: paper.index }
  }))
}

/** The written tune, on the harp and the strings, so that it is whole even where the papers miss a note of it. */
function addTune({ bars, time, strength, add }) {
  bars.forEach(({ verse, tune }, b) => tune.forEach(({ note, at, long }) => {
    const start = time(b, at)
    const power = strength(b, at)
    for (const { octave, loud } of verse.harp.tune) add(start, 'harp', note + 12 * octave, loud * power, { part: 'tune' })
    for (const { octave, loud } of verse.strings) {
      add(start, 'strings', note + 12 * octave, loud * power, { part: 'tune', long: time(b, at + long) - start, bright: power })
    }
  }))
}

/** The chords, held by the strings. A voice that keeps its note is tied over the bar line, except where a new line begins. */
function addChords({ bars, time, strength, add }) {
  const voices = Math.max(...bars.map(({ chord }) => chord.length))
  for (let v = 0; v < voices; v += 1) {
    let held = null
    const release = () => {
      if (held) add(held.at, v ? 'strings' : 'bass', held.note, held.loud, { part: 'chord', long: held.until - held.at, bright: held.bright })
      held = null
    }
    bars.forEach(({ chord, bar }, b) => {
      if (!chord[v]) release()
      chord[v]?.forEach((note, i, voice) => {
        const at = time(b, i * 16)
        const until = time(b, i + 1 < voice.length ? 16 : TICKS)
        if (held?.note === note && bar % 4) {
          held.until = until
          return
        }
        release()
        const power = strength(b, 12)
        held = { at, until, note, bright: power, loud: power * (v ? 0.34 : 0.6) }
      })
    })
    release()
  }
}

/** The harp opens the piece, gives each bar its bass, breaks the chords in the later years, and answers on any eighth that the papers leave empty. */
function addHarp({ bars, end, time, strength, add }) {
  OPENING.forEach((note, i) => add(0.12 + 0.13 * i, 'harp', note, 0.5 - 0.03 * i, { part: 'chord' }))
  bars.forEach(({ verse, bar, tune, chord, placed }, b) => {
    if (b > 1) add(time(b, 0), 'harp', chord[0][0], 0.7 * strength(b, 0), { part: 'chord' })
    const runsUp = b === end - 12
    if (runsUp) RUN_UP.forEach((note, i) => add(time(b, 16 + (8 * i) / RUN_UP.length), 'harp', note, strength(b, 16) * (0.3 + 0.05 * i), { part: 'chord' }))

    const taken = new Set(placed.map(({ tick }) => Math.round(tick / 4)))
    for (const eighth of [1, 2, 3, 4, 5]) {
      const free = !placed[0]?.run && !taken.has(eighth)
      if (!free && !verse.harp.chord.includes(eighth)) continue
      // Where a line of the tune ends, let it breathe.
      if ((bar % 4 === 3 && eighth === 5) || (b === end && eighth > 2) || (runsUp && eighth > 3)) continue
      // Up and down the chord that the strings hold, without its bass, and never a semitone from the tune while it rings.
      const names = new Set(chord.slice(1).map((voice) => nameOf(eighth > 3 ? voice.at(-1) : voice[0])))
      const sung = tune.filter(({ at, long }) => at + long > 4 * eighth && at <= 4 * eighth + 8).map(({ note }) => note)
      const strings = Array.from({ length: 22 }, (_, i) => i - 17)
        .filter((note) => names.has(nameOf(note)) && sung.every((other) => ![1, 11].includes(nameOf(note - other))))
      const lowest = strings.findIndex((note) => note >= (verse.harp.chord.length > 2 ? -17 : -12))
      const note = strings[Math.min(strings.length - 1, lowest + [0, 1, 2, 3, 2, 1][eighth])]
      add(time(b, 4 * eighth), 'harp', note, strength(b, 4 * eighth) * (free ? 0.42 : 0.3), { part: 'chord' })
    }
  })
}

/** The end. Everybody sounds once, from the top of the comb down and slower and slower, so that the last three tines are mi, re, do. */
function addFinale({ notes, add }, from) {
  const everyone = notes.map((note, person) => ({ note, person })).sort((a, b) => b.note - a.note)
  // Tines below the keynote, which only a larger group has, go first, or they would blur the last note.
  const order = [...everyone.filter(({ note }) => note < 0).reverse(), ...everyone.filter(({ note }) => note >= 0)]
  let at = from
  const finale = order.map(({ note, person }, i) => {
    const left = order.length - 1 - i
    const now = at
    add(now, 'tine', note, left < 3 ? 0.8 : 0.36 + 0.02 * Math.min(i, 12), { person })
    at += { 3: 0.36, 2: 0.62, 1: 0.78 }[left] ?? 0.1 + 0.006 * i
    return { at: now, person }
  })
  const home = finale.at(-1).at
  // The last chord is let go slowly.
  add(from - 0.1, 'bass', AMEN.bass, 0.5, { part: 'chord', long: home + 2.7 - from, bright: 0.8, fade: 0.7 })
  AMEN.leaning.forEach((note) => add(from - 0.1, 'strings', note, 0.34, { part: 'chord', long: home + 0.1 - from, bright: 0.8 }))
  AMEN.home.forEach((note) => add(home, 'strings', note, 0.34, { part: 'chord', long: 2.6, bright: 0.7, fade: 0.7 }))
  ;[AMEN.bass, ...AMEN.home].forEach((note, i) => add(home + 0.05 * i, 'harp', note, i ? 0.42 : 0.8, { part: 'chord' }))
  return finale
}
