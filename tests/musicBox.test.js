import assert from 'node:assert/strict'
import test from 'node:test'
import { TICKS, versesFor } from '../app/year-in-review/components/carol.js'
import { combOf, nameOf } from '../app/year-in-review/components/comb.js'
import { buildScore, setMonth } from '../app/year-in-review/components/score.js'
import { LOW_STRINGS, STRINGS, harp, players, room, tine } from '../app/year-in-review/components/sounds.js'
import { seededRandom } from '../lib/snowCrystal.js'

/** Three years of made-up papers in no order: some people write far more than others, one paper has a crowd on it, and
 *  every October has a meeting on the 1st. */
function makeUp(seed, { people = 15, years = 3, papers = 320 } = {}) {
  const random = seededRandom(seed)
  const somebody = () => Math.floor(people * random() ** 2)
  return Array.from({ length: papers }, (_, index) => {
    const meeting = random() < 0.2
    const team = new Set([somebody()])
    while ((random() < 0.3 || index === 9) && team.size < Math.min(people, 11)) team.add(somebody())
    return {
      year: 2024 + Math.floor(years * random()),
      month: meeting ? 10 : 1 + Math.floor(12 * random()),
      day: meeting ? 1 : 1 + Math.floor(28 * random()),
      team: [...team].sort((a, b) => a - b),
    }
  })
}

const strikesOf = (score, paper) => score.events.filter((event) => event.voice === 'tine' && event.paper === paper)

/** How many notes of the tune a paper strikes. Off the tune the papers are wind chimes. */
const sungIn = (score) => new Set(score.events.filter(({ sung }) => sung).map(({ paper }) => paper)).size
const TUNE = versesFor(3).flatMap((verse) => verse.tune).flat().length

test('every paper sounds once, in order of date, in the bar of its month, with the notes of its people', () => {
  for (const seed of ['a', 'b', 'c']) {
    const papers = makeUp(seed)
    const score = buildScore(papers, 15)
    assert.deepEqual(score.papers.map(({ paper }) => paper).sort((a, b) => a - b), papers.map((_, index) => index))
    assert.equal(score.months.length, 36)
    assert.deepEqual([score.months[0].year, score.months[0].month, score.months[35].year, score.months[35].month], [2024, 1, 2026, 12])
    const dates = score.papers.map(({ paper }) => papers[paper].year * 10000 + papers[paper].month * 100 + papers[paper].day)
    assert.deepEqual(dates, [...dates].sort((a, b) => a - b))
    const ends = [...score.months.slice(1).map(({ at }) => at), score.finale[0].at]
    score.papers.forEach(({ at, paper }, index) => {
      const { year, month, team } = papers[paper]
      const bar = (year - 2024) * 12 + month - 1
      assert.ok(at >= score.months[bar].at && at < ends[bar], `paper ${paper} leaves its bar`)
      if (index) assert.ok(at > score.papers[index - 1].at, `paper ${paper} sounds together with the one before`)
      const strikes = strikesOf(score, paper)
      assert.deepEqual(strikes.map(({ person }) => person).sort((a, b) => a - b), team)
      strikes.forEach(({ note, person, at: struck }) => {
        assert.equal(note, score.notes[person])
        assert.ok(struck >= at && struck < at + 0.25)
      })
    })
  }
})

test('everybody has a note of their own, whatever the size of the group', () => {
  for (const people of [1, 4, 15, 16, 22]) {
    const { notes, finale } = buildScore(makeUp('group', { people, papers: 90 }), people)
    assert.equal(new Set(notes).size, people)
    assert.ok(notes.every((note) => [0, 2, 4, 7, 9].includes(nameOf(note))))
    assert.deepEqual([...notes].sort((a, b) => a - b), combOf(people))
    assert.ok(Math.max(...notes) <= Math.max(...combOf(15)), 'a larger group reaches further down, not further up')
    // At the end each of us sounds once more, and the last note is the keynote.
    assert.deepEqual(finale.map(({ person }) => person).sort((a, b) => a - b), notes.map((_, person) => person))
    assert.equal(notes[finale.at(-1).person], 0)
    if (people > 2) assert.deepEqual(finale.slice(-3).map(({ person }) => notes[person]), [4, 2, 0])
  }
})

test('the same papers always give the same music, and a few more or fewer do not spoil it', () => {
  const papers = makeUp('steady')
  assert.deepEqual(buildScore(papers, 15), buildScore(papers, 15))
  for (const list of [papers, papers.slice(7), papers.filter((_, index) => index % 40 !== 3), makeUp('other'), makeUp('fewer', { papers: 200 })]) {
    const score = buildScore(list, 15)
    assert.ok(score.seconds > 85 && score.seconds < 110, `${score.seconds} seconds`)
    assert.ok(sungIn(score) > TUNE * 0.55, `${sungIn(score)} of ${TUNE} notes`)
  }
})

test('a paper with nobody on it is a rest, and spoils nothing around it', () => {
  // It happens when somebody leaves the group. Their note goes with them, and a paper of theirs alone keeps only its place.
  const papers = makeUp('steady').map((paper, index) => (index % 60 === 5 ? { ...paper, team: [] } : paper))
  const score = buildScore(papers, 15)
  assert.equal(score.papers.length, papers.length)
  score.papers.forEach(({ at, paper }, index) => {
    if (index) assert.ok(at > score.papers[index - 1].at, `paper ${paper} sounds together with the one before`)
    assert.equal(strikesOf(score, paper).length, papers[paper].team.length)
  })
  assert.ok(sungIn(score) > TUNE * 0.55, `${sungIn(score)} of ${TUNE} notes`)
})

test('a paper goes to the note of the tune that it can sing, and a full month runs in even notes', () => {
  const [{ tune, chords }] = versesFor(3)
  const notes = [16, 14, 12, 19] // E, D, C, and G: the first bar of the tune is E, D, C
  const paper = (day, ...team) => ({ day, team })
  const ticks = (papers) => setMonth(papers, tune[0], chords[0], notes).map(({ tick }) => tick)
  assert.deepEqual(ticks([paper(3, 0), paper(9, 1), paper(20, 2)]), [0, 12, 16])
  assert.deepEqual(ticks([paper(9, 2)]), [16])
  // Papers of one day may change places for it, and others may not.
  assert.deepEqual(setMonth([paper(1, 2), paper(1, 0)], tune[0], chords[0], notes).map(({ paper: { team } }) => team[0]), [0, 2])
  assert.deepEqual(setMonth([paper(1, 2), paper(2, 0)], tune[0], chords[0], notes).map(({ paper: { team } }) => team[0]), [2, 0])
  for (const count of [13, 24, 25, 47]) {
    const placed = ticks(Array.from({ length: count }, (_, index) => paper(1, index % 4)))
    assert.equal(new Set(placed).size, count)
    assert.ok(placed.every((tick, index) => tick < TICKS && (!index || tick > placed[index - 1])))
  }
  assert.deepEqual(ticks([]), [])
})

test('the written music fills its bars', () => {
  assert.deepEqual([1, 2, 3, 4].map((years) => versesFor(years).length), [1, 2, 3, 4])
  for (const { tune, chords, loud } of versesFor(4)) {
    assert.equal(tune.length, 12)
    assert.equal(chords.length, 12)
    assert.equal(loud.length, 3)
    tune.forEach((bar) => assert.equal(bar.at(-1).at + bar.at(-1).long, TICKS))
    chords.flat(2).forEach((note) => assert.ok(Number.isInteger(note)))
  }
})

test('the music copes with an empty list, a single paper, and somebody without papers', () => {
  assert.deepEqual(buildScore([], 5).papers, [])
  const { papers, months, finale, events } = buildScore([{ year: 2026, month: 12, day: 31, team: [1] }], 3)
  assert.deepEqual([papers.length, months.length, finale.length], [1, 12, 3])
  assert.ok(events.every(({ at, note, loud }) => at >= 0 && Number.isInteger(note) && loud > 0 && loud < 1.4))
})

test('no sound clicks when it starts, ends, or goes round', () => {
  const rate = 24000
  const loudest = (samples) => samples.reduce((most, sample) => Math.max(most, Math.abs(sample)), 0)
  for (const frequency of [104, 415, 830, 2794]) {
    for (const samples of [...Object.values(tine(frequency, rate)), harp(frequency, rate)]) {
      assert.ok(samples.every(Number.isFinite))
      assert.ok(loudest(samples) > 0.05 && loudest(samples) < 1.2, `${loudest(samples)} at ${frequency}`)
      assert.equal(Math.abs(samples[0]), 0)
      assert.ok(Math.abs(samples.at(-1)) < 1e-4)
    }
  }
  for (const group of [STRINGS, LOW_STRINGS]) {
    // With one pure overtone the curve bends so little that a seam would stand out.
    const loop = players(220, rate, { ...group, overtone: (n) => (n === 1 ? 1 : 0) }, 8192)
    const bends = loop.map((sample, index) => Math.abs(sample - 2 * loop.at(index - 1) + loop.at(index - 2)))
    assert.ok(loudest(bends.slice(0, 2)) <= loudest(bends.slice(2)), 'the end of the loop does not meet its beginning')
  }
  const [left, right] = room(rate)
  assert.equal(left.length, right.length)
  assert.ok([...left, ...right].every(Number.isFinite))
})

test('the room treats a note the same way on every device', () => {
  // How much louder a note gets with its share of the room, in decibels, on each side.
  const gain = (rate, frequency) => room(rate).map((side) => {
    let [x, y] = [1, 0]
    side.forEach((sample, i) => {
      x += 0.4 * sample * Math.cos((2 * Math.PI * frequency * i) / rate)
      y += 0.4 * sample * Math.sin((2 * Math.PI * frequency * i) / rate)
    })
    return 20 * Math.log10(Math.hypot(x, y))
  })
  for (const frequency of [208, 415, 830, 1661, 2794]) {
    const phone = gain(48000, frequency)
    for (const rate of [44100, 96000]) {
      gain(rate, frequency).forEach((side, i) => assert.ok(Math.abs(side - phone[i]) < 1.5, `${side} and ${phone[i]} at ${frequency} hertz`))
    }
  }
})
