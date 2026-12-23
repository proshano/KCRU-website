// Who gets which tine of the music box.
import { TICKS } from './carol.js'

/** A note without its octave: 0 is C, 2 is D, and so on. */
export const nameOf = (note) => ((note % 12) + 12) % 12

/** The tines of the box: five to the octave (C D E G A), so that any two of them sound well together. */
export function combOf(people) {
  const tine = (i) => [0, 2, 4, 7, 9][((i % 5) + 5) % 5] + 12 * Math.floor(i / 5)
  // Three octaves are enough. A larger group gets more tines at the low end, where they are kinder to the ear.
  const lowest = Math.min(0, 15 - people)
  return Array.from({ length: people }, (_, i) => tine(lowest + i))
}

/** The places in a bar where so many papers may sound, in ticks: 4 to a beat, then 6, then 8, then as many as it takes. */
export function placesFor(count, ticks = TICKS) {
  const share = ticks / TICKS
  const places = [12, 18, 24].find((many) => count <= Math.floor(many * share)) || 3 * Math.ceil(count / share / 3)
  return Array.from({ length: Math.floor(places * share) }, (_, i) => (i * TICKS) / places)
}

/** How well a paper sings a note of the tune: 0 not at all, 1 in another octave, 1.6 in the octave of the box, which is one above the written tune. */
export function sings(team, notes, note) {
  let best = 0
  for (const person of team) {
    if (notes[person] === note + 12) return 1.6
    if (nameOf(notes[person] - note) === 0) best = 1
  }
  return best
}

/** The most that a month can sing of its bar of the tune, in order of date and with a place left for every paper. */
function reach(papers, bar, notes) {
  const places = placesFor(papers.length).length
  const at = bar.map((note) => (note.at * places) / TICKS)
  // best[n][i] is the most that is sung up to note n of the tune when paper i falls on it.
  const best = bar.map(() => new Float64Array(papers.length))
  let most = 0
  bar.forEach(({ note }, n) => {
    const each = papers.map(({ team }) => sings(team, notes, note))
    papers.forEach((paper, i) => {
      if (i > at[n] || papers.length - i > places - at[n]) return
      // Papers of one day may change places, so any of them could be the one on this note.
      let own = each[i]
      for (let j = i - 1; j >= 0 && papers[j].day === paper.day; j -= 1) own = Math.max(own, each[j])
      for (let j = i + 1; j < papers.length && papers[j].day === paper.day; j += 1) own = Math.max(own, each[j])
      if (!own) return
      let before = 0
      for (let m = 0; m < n; m += 1) {
        for (let j = 0; j < i; j += 1) if (i - j <= at[n] - at[m]) before = Math.max(before, best[m][j])
      }
      best[n][i] = before + own
      most = Math.max(most, best[n][i])
    })
  })
  return most
}

/**
 * Gives every person a tine of their own, and returns the note of each. It starts with the people who have the most
 * papers in the middle of the comb. Then any two people change tines whenever the music gains by it, until nothing
 * helps. `months` holds the papers of each bar, and `tune` the tune of each bar.
 */
export function handOutNotes(papers, months, tune, people) {
  const count = Array.from({ length: people }, (_, person) => papers.filter(({ team }) => team.includes(person)).length)
  const fromMiddle = (note) => Math.abs(Math.floor(note / 12) - 1)
  const tines = combOf(people).sort((a, b) => fromMiddle(a) - fromMiddle(b) || a - b)
  const notes = []
  count.map((of, person) => ({ of, person }))
    .sort((a, b) => b.of - a.of || a.person - b.person)
    .forEach(({ person }, rank) => { notes[person] = tines[rank] })

  // The gain is the tune that the papers can sing. The costs are wide leaps, whole tones struck together, and much
  // traffic in the highest octave, which tires the ear.
  const worth = () => {
    let total = 0
    months.forEach((month, bar) => { if (month.length) total += reach(month, tune[bar], notes) })
    let last = null
    for (const { team } of papers) {
      if (!team.length) continue
      let top = -Infinity
      for (const person of team) top = Math.max(top, notes[person])
      if (last !== null) total -= 0.01 * Math.max(0, Math.abs(top - last) - 5)
      last = top
      if (team.length > 1) for (const a of team) for (const b of team) if (notes[a] - notes[b] === 2) total -= 0.06
    }
    count.forEach((of, person) => { if (notes[person] >= 24) total -= 0.03 * of })
    return total
  }

  let best = worth()
  for (let better = true; better;) {
    better = false
    for (let a = 0; a < people; a += 1) {
      for (let b = a + 1; b < people; b += 1) {
        ;[notes[a], notes[b]] = [notes[b], notes[a]]
        const now = worth()
        if (now > best + 1e-9) {
          best = now
          better = true
        } else [notes[a], notes[b]] = [notes[b], notes[a]]
      }
    }
  }
  return notes
}
