// The written music: the tune, the chords under it, and who plays what in which year.
// Nothing here depends on the papers. score.js sets the papers to it.

const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

/** Semitones above C5. Everything is written in C, and the player decides how high C5 sounds. */
export function pitch(name) {
  const [, letter, sign, octave] = name.match(/^([A-G])([b#]?)(\d)$/)
  return STEPS[letter] + ({ b: -1, '#': 1 }[sign] || 0) + (octave - 5) * 12
}

/** A bar of three beats has 24 ticks: 8 to a beat, 4 to an eighth, 2 to a sixteenth. */
export const TICKS = 24

const bars = (text) => text.trim().split(/\s*\|\s*/)

// A tune is written bar by bar, each note with its length in eighths.
const tune = (text) => bars(text).map((bar) => {
  let at = 0
  return bar.split(/\s+/).map((word) => {
    const [name, eighths] = word.split(':')
    const note = { note: pitch(name), at, long: eighths * 4 }
    at += note.long
    return note
  })
})

// A chord is written from the bass up. "C4-B3" is a voice that moves on the third beat.
const chords = (text) => bars(text).map((bar) => bar.split(/\s+/).map((voice) => voice.split('-').map(pitch)))

// Three lines of four bars. Two of them open with the turn that people remember, and the last one turns it upward.
const SONG = tune(`
  E5:3 D5:1 C5:2 | G5:4 A5:2 | C6:3 A5:1 G5:2 | E5:6 |
  E5:3 D5:1 C5:2 | A5:4 G5:2 | E5:3 D5:1 E5:2 | D5:6 |
  E5:3 G5:1 A5:2 | C6:4 A5:2 | G5:3 E5:1 D5:2 | C5:6`)

// The answer moves in even beats, falls where the song rises, and ends open, so that the song has to come back.
const ANSWER = tune(`
  A5:2 G5:2 E5:2 | D5:4 E5:2 | G5:2 E5:2 D5:2 | C5:6 |
  A5:2 G5:2 E5:2 | G5:4 A5:2 | C6:3 A5:1 G5:2 | A5:6 |
  A5:2 C6:2 D6:2 | E6:4 D6:2 | C6:3 A5:1 G5:2 | D5:6`)

// The harp plays the tune in two octaves, because the speaker of a phone loses most of the lower one.
const HARP_TUNE = [{ octave: -1, loud: 0.95 }, { octave: 0, loud: 0.55 }]

/**
 * A verse is a year and a bar is a month.
 * `loud` is the strength of its three lines, and `wait` is how much longer some bars take, as a share of a bar.
 * `strings` and `harp.tune` list the octaves in which they play the tune, and `harp.chord` the eighths of every bar on
 * which the harp breaks the chord. It also answers on any eighth that the papers leave empty.
 */
export const VERSES = {
  // Quiet, with the tune on the harp. The bass holds one note through the whole first line.
  first: {
    tune: SONG,
    chords: chords(`
      C3 G3 E4 | C3 A3 E4 | C3 A3 F4 | C3 G3 E4 |
      F2 A3 C4 E4 | E2 G3 C4 E4 | D3 F3 C4 E4 | G2 F3 C4-B3 D4 |
      A2 G3 C4 E4 | F2 A3 C4 E4 | G2 G3-F3 C4-B3 E4-D4 | C3 G3 C4 E4`),
    loud: [0.76, 0.82, 0.93],
    wait: { 4: 0.03, 8: 0.05, 12: 0.1 },
    strings: [{ octave: -1, loud: 0.8 }],
    harp: { tune: HARP_TUNE, chord: [] },
  },
  // The strings take the tune over a bass that walks down for eight bars and then waits on the fifth.
  middle: {
    tune: ANSWER,
    chords: chords(`
      A3 C4 E4 G4 | G3 C4 E4 G4 | F3 A3 C4 E4 | E3 G3 C4 E4 |
      D3 A3 C4 F4 | C3 A3 C4 E4 | Bb2 A3 D4 F4 | A2 A3 C4 F4 |
      G2 F3 A3 D4 | G2 G3 C4 E4 | G2 A3 C4 F4 | G2 G3-F3 C4-B3 D4`),
    loud: [0.84, 0.94, 1.05],
    wait: { 4: 0.03, 8: 0.05, 11: 0.04, 12: 0.2 },
    strings: [{ octave: 0, loud: 0.75 }],
    harp: { tune: [], chord: [2, 4] },
  },
  // Everybody. A chord from outside the key falls on the long high note of October, and the last two bars let go.
  last: {
    tune: SONG,
    chords: chords(`
      C3 G3 C4 E4 G4 | C3-B2 G3 C4-D4 E4-G4 G4 | A2 G3 C4 E4 | G2 G3 C4 E4 |
      F2 A3 C4 E4 A4 | E2 G3 C4 E4 G4 | D3 F3 C4 E4 A4 | G2 F3 C4-B3 D4 G4 |
      A2 G3 C4 E4 A4 | Bb2 A3 D4 F4 A4 | G2 G3-F3 C4-B3 E4-D4 G4 | C3 G3 C4 E4`),
    loud: [0.98, 1.08, 1.34],
    wait: { 4: 0.03, 8: 0.05, 11: 0.12, 12: 0.32 },
    strings: [{ octave: -1, loud: 0.8 }, { octave: 0, loud: 0.5 }],
    harp: { tune: HARP_TUNE, chord: [1, 2, 3, 4, 5] },
  },
}

/** The verses for a number of years: a first, a last, and in between the answer and the song by turns. */
export function versesFor(years) {
  if (years < 2) return [VERSES.last]
  const between = Array.from({ length: years - 2 }, (_, i) => (i % 2 ? VERSES.first : VERSES.middle))
  return [VERSES.first, ...between, VERSES.last]
}

/** Before the first bar the harp opens the chord, and before the last verse it runs up to it. */
export const OPENING = ['C3', 'G3', 'C4', 'E4', 'G4'].map(pitch)
export const RUN_UP = ['G3', 'A3', 'C4', 'D4', 'G4', 'A4'].map(pitch)

/** After the last bar everybody sounds once more over an amen: the chord of F, and home. */
export const AMEN = { bass: pitch('C3'), leaning: ['A3', 'C4', 'F4'].map(pitch), home: ['G3', 'C4', 'E4'].map(pitch) }
