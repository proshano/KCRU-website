import assert from 'node:assert/strict'
import test from 'node:test'
import { TIPS, crystalArm, groupCrystal, paperCrystal, personCrystal, placeOnArm } from '../lib/snowCrystal.js'
import { LETTER_SUBJECTS, countPairs, growCrystals, seatPeople } from '../lib/yearInReviewLetter.js'
import { buildGreatFlake, packDisc, packEqual, settleBetween } from '../app/year-in-review/components/formations.js'
import { BAR_SECONDS, buildScore, noteOf } from '../app/year-in-review/components/score.js'

const PEOPLE = 15

test('a branch grows in the place of each person on the paper, and nowhere else', () => {
  const crystal = paperCrystal({ team: [9, 3, 3], places: PEOPLE, tip: 'ring', words: 12, seed: 'doi:10.1000/a' })
  assert.deepEqual(crystal.branches.map(({ place, at }) => [place, at]), [[3, placeOnArm(3, PEOPLE)], [9, placeOnArm(9, PEOPLE)]])
  assert.equal(crystal.rings, 12)
  assert.deepEqual(groupCrystal(PEOPLE).branches.map((branch) => branch.place), Array.from({ length: PEOPLE }, (_, place) => place))
})

test('a paper always grows the same crystal, and another paper by the same people a different one', () => {
  const same = { team: [3], places: PEOPLE, tip: 'fork', words: 10 }
  assert.deepEqual(paperCrystal({ ...same, seed: 'doi:10.1000/a' }), paperCrystal({ ...same, seed: 'doi:10.1000/a' }))
  const grown = Array.from({ length: 300 }, (_, index) => JSON.stringify(paperCrystal({ ...same, seed: `doi:10.1000/${index}` })))
  assert.equal(new Set(grown).size, grown.length)
})

test('no part of an arm crosses into the next one, whatever the paper', () => {
  const crystals = [
    groupCrystal(PEOPLE),
    personCrystal({ place: 2, places: PEOPLE, shared: [{ place: 0, papers: 30 }, { place: 1, papers: 1 }, { place: 14, papers: 4 }], tip: 'helix' }),
    ...TIPS.map((tip, index) => paperCrystal({ team: [index, index * 2], places: PEOPLE, tip, words: 33, seed: tip })),
  ]
  for (const crystal of crystals) {
    const { facets, lines } = crystalArm(crystal, { heart: false })
    for (const { points } of [...facets, ...lines]) {
      for (const [x, y] of points) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y))
        assert.ok(Math.hypot(x, y) <= 1.02, `${crystal.tip} reaches ${Math.hypot(x, y)}`)
        assert.ok(Math.abs(y) <= x * Math.tan(Math.PI / 6) + 0.012, `${crystal.tip} leaves its sixth at ${x}, ${y}`)
      }
    }
  }
})

test('every subject has a tip of its own', () => {
  assert.deepEqual([...LETTER_SUBJECTS.map((subject) => subject.tip)].sort(), [...TIPS].sort())
})

const storm = {
  people: Array.from({ length: 5 }, (_, index) => ({ name: `Person ${index}` })),
  subjects: [{ tip: 'ring' }, { tip: 'fork' }],
  papers: [
    { id: 'a', title: 'One two three', team: [0, 1], subject: 1, year: 2025, month: 1, day: 1 },
    { id: 'b', title: 'One two', team: [0, 1, 4], subject: 0, year: 2025, month: 1, day: 1 },
    { id: 'c', title: 'One', team: [2], subject: 1, year: 2025, month: 3, day: 31 },
    { id: 'd', title: 'One two three four', team: [0], subject: 1, year: 2026, month: 1, day: 20 },
  ],
}

test('a person has a branch for each co-author, longer for the one they wrote with most', () => {
  assert.deepEqual(countPairs(storm).sort(), [[0, 1, 2], [0, 4, 1], [1, 4, 1]])
  const { papers, people, group } = growCrystals(storm)
  assert.deepEqual(papers.map((crystal) => crystal.tip), ['fork', 'ring', 'fork', 'fork'])
  assert.equal(group.branches.length, 5)
  assert.deepEqual(people[0].branches.map(({ place, barbs }) => [place, barbs]), [[1, 2], [4, 1]])
  assert.equal(people[0].tip, 'fork')
  // Near the tip a branch has less room, so compare how much of the room each one fills.
  const alone = personCrystal({ place: 0, places: 5, shared: [{ place: 4, papers: 1 }] }).branches[0]
  assert.ok(people[0].branches[1].length < alone.length)
  assert.deepEqual(people[2].branches, [])
})

test('everyone gets one seat in the circle', () => {
  const seats = seatPeople(storm)
  assert.deepEqual([...seats].sort(), [0, 1, 2, 3, 4])
  assert.deepEqual(seats, seatPeople(storm))
  assert.deepEqual(seatPeople(), [])
})

test('the great snowflake uses every flake once, none over another, and has six equal arms', () => {
  for (const [width, height] of [[600, 600], [1350, 850], [370, 790]]) {
    for (const count of [330, 277, 270, 61, 7, 3, 1]) {
      const { points, radius } = buildGreatFlake(count, width, height)
      assert.equal(points.length, count)
      points.forEach(([x, y], index) => {
        assert.ok(x - radius > -0.01 && x + radius < width + 0.01, `${count} flakes leave the box sideways`)
        assert.ok(y - radius > -0.01 && y + radius < height + 0.01, `${count} flakes leave the box`)
        // The tips of two neighbors may meet.
        for (const [otherX, otherY] of points.slice(index + 1)) {
          assert.ok(Math.hypot(otherX - x, otherY - y) > radius * 1.7, `${count} flakes overlap`)
        }
      })
    }
  }
  const arms = buildGreatFlake(270, 600, 600).points.map(([x, y]) => [x - 300, y - 300])
  const has = ([x, y]) => arms.some(([a, b]) => Math.hypot(a - x, b - y) < 0.01)
  const [cos, sin] = [Math.cos(Math.PI / 3), Math.sin(Math.PI / 3)]
  assert.ok(arms.every(([x, y]) => has([x * cos - y * sin, x * sin + y * cos])))
})

test('the papers of a journal stand side by side inside their box, whatever their number', () => {
  for (const [width, height] of [[416, 270], [120, 150], [260, 170]]) {
    for (let count = 1; count <= 40; count += 1) {
      const { points, radius } = packEqual(count, width, height)
      assert.equal(points.length, count)
      points.forEach(([x, y], index) => {
        assert.ok(x - radius > -0.01 && x + radius < width + 0.01, `${count} papers leave the box sideways`)
        assert.ok(y - radius > -0.01 && y + radius < height + 0.01, `${count} papers leave the box`)
        for (const [otherX, otherY] of points.slice(index + 1)) {
          assert.ok(Math.hypot(otherX - x, otherY - y) > radius * 2 - 0.01, `${count} papers overlap`)
        }
      })
    }
  }
  assert.deepEqual(packEqual(0, 400, 200).points, [])
})

test('shared papers settle inside the circle, clear of one another and of the faces', () => {
  const faces = Array.from({ length: 6 }, (_, index) => [300 + 260 * Math.cos((index * Math.PI) / 3), 300 + 260 * Math.sin((index * Math.PI) / 3)])
  const teams = Array.from({ length: 30 }, (_, index) => [index % 6, (index * 5 + 1) % 6 === index % 6 ? (index + 3) % 6 : (index * 5 + 1) % 6])
  const settled = settleBetween(teams, faces, { radiusOf: () => 14, faceRadius: 35, center: [300, 300], reach: 210 })
  settled.forEach(({ point: [x, y] }, index) => {
    assert.ok(Math.hypot(x - 300, y - 300) <= 210.01)
    for (const [fx, fy] of faces) assert.ok(Math.hypot(x - fx, y - fy) > 40)
    for (const { point: [ox, oy] } of settled.slice(index + 1)) assert.ok(Math.hypot(x - ox, y - oy) > 20)
  })
  assert.equal(packDisc(40, 200, 200, 14).length, 40)
  assert.deepEqual(packDisc(3, 200, 200, 14)[0], [100, 100])
})

test('the music plays every paper once, in its month, with a note for each person', () => {
  const score = buildScore(storm.papers, storm.people.length)
  assert.equal(score.months.length, 13)
  assert.deepEqual(score.months.at(-1), { at: 12 * BAR_SECONDS, year: 2026, month: 1 })
  assert.deepEqual(score.papers.map(({ index, notes }) => [index, notes.length]), [[0, 2], [1, 3], [2, 1], [3, 1]])
  const barOf = ({ at }) => Math.floor(at / BAR_SECONDS + 1e-6)
  assert.deepEqual(score.papers.map(barOf), [0, 0, 2, 12])
  // Two papers of one day do not sound at once.
  assert.notEqual(score.papers[0].at, score.papers[1].at)
  // The same person sounds higher after the new year.
  assert.equal(score.papers[0].notes[0], noteOf(0))
  assert.ok(score.papers[3].notes[0] > noteOf(0))
  assert.equal(score.finale.notes.length, 5)
  assert.ok(score.seconds > score.finale.at)
  assert.deepEqual(buildScore([], 5).papers, [])
})
