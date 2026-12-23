// The snow crystals of the holiday letter (`/year-in-review`): one for each paper and one for
// each investigator. This module is geometry only; `ice.js` beside the letter draws it.
// Nothing here is random: the same paper always grows the same crystal.
//
// A crystal has six equal arms. `x` runs along an arm from the heart (0) to the tip (1).
// Every investigator has a fixed place on the arm, by surname, and a pair of branches grows
// there when that person is on the paper.

const ROOT3_2 = Math.sqrt(3) / 2
const TAN30 = 1 / Math.sqrt(3)
const FIRST_PLACE = 0.34
const LAST_PLACE = 0.88
// The plate at the heart: six kidneys, then a ring for each word of the title.
const ROSETTE = 0.125
const RING = 0.0062
/** The part of a crystal's radius that a portrait at its heart can fill. */
export const PORTRAIT = 0.296
// The most papers that show as barbs on one branch of an investigator's crystal.
const BARBS = 7

/** How far out on the arm a place sits. */
export function placeOnArm(place, places) {
  return places > 1 ? FIRST_PLACE + ((LAST_PLACE - FIRST_PLACE) * place) / (places - 1) : 0.6
}

// How long a branch can be at `x`: it stops where it would meet the next arm (near the heart)
// or where it runs out of time (near the tip, which froze last).
function reach(x) {
  return Math.min(0.86 * x, 0.7 * (1 - x) + 0.045)
}

/** A repeatable stream of numbers from 0 to 1, seeded by a paper's identifier. */
export function seededRandom(text) {
  let h = 2166136261
  for (const char of String(text)) h = Math.imul(h ^ char.codePointAt(0), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    h ^= h >>> 16
    return (h >>> 0) / 4294967296
  }
}

/** The tips, one shape for each subject. */
export const TIPS = ['kidneys', 'helix', 'tuft', 'ring', 'blade', 'tablet', 'fork', 'chevron']

/**
 * The crystal of one paper. `team` holds the places of its investigators among `places`,
 * `tip` the shape for its subject, `words` the length of its title, and `seed` its
 * identifier, which settles the small spurs that make it unlike any other.
 */
export function paperCrystal({ team = [], places = 1, tip = 'chevron', words = 12, seed = '' }) {
  const random = seededRandom(seed)
  const branches = [...new Set(team)].sort((a, b) => a - b).map((place) => {
    const at = placeOnArm(place, places)
    return { place, at, length: reach(at) * (0.95 + random() * 0.05), barbs: 1 + Math.floor(random() * 3) }
  })
  const spurs = []
  const wanted = 3 + Math.floor(random() * 5)
  for (let tries = 0; spurs.length < wanted && tries < 40; tries += 1) {
    const at = 0.36 + random() * 0.46
    if ([...branches, ...spurs].some((other) => Math.abs(other.at - at) < 0.05)) continue
    spurs.push({ at, length: reach(at) * (0.16 + random() * 0.24) })
  }
  return {
    branches,
    spurs: spurs.sort((a, b) => a.at - b.at),
    tip,
    rings: Math.max(2, Math.min(40, words)),
    stem: 0.014 + random() * 0.013,
    flare: 1.2 + random() * 1.5,
  }
}

/**
 * The crystal of one investigator: a pair of branches for each colleague they wrote with,
 * longer the more papers the two share, with a barb for each paper up to `BARBS`.
 */
export function personCrystal({ place = 0, places = 1, shared = [], tip = 'chevron' }) {
  const wrote = shared.filter(({ papers }) => papers > 0).sort((a, b) => a.place - b.place)
  const most = Math.max(1, ...wrote.map(({ papers }) => papers))
  return {
    branches: wrote.map(({ place: other, papers }) => {
      const at = placeOnArm(other, places)
      const share = Math.log(1 + papers) / Math.log(1 + most)
      return { place: other, at, length: reach(at) * (0.3 + 0.7 * share), barbs: Math.min(BARBS, papers) }
    }),
    spurs: [],
    own: placeOnArm(place, places),
    tip,
    rings: 14,
    stem: wrote.length > 6 ? 0.016 : 0.022,
    flare: wrote.length > 6 ? 1.4 : 2.2,
  }
}

const mirror = (points) => points.map(([x, y]) => [x, -y])

/** A kidney seen from the front, `size` from its middle to its pole, with the hilum toward
 *  `facing` (radians). */
function kidney(cx, cy, size, facing, steps = 28) {
  const points = []
  for (let index = 0; index < steps; index += 1) {
    const t = (index / steps) * Math.PI * 2
    const notch = Math.exp(-(((t - Math.PI) / 0.55) ** 2))
    const x = -(0.55 * Math.cos(t) + 0.5 * notch)
    const y = Math.sin(t)
    points.push([
      cx + size * (x * Math.cos(facing) - y * Math.sin(facing)),
      cy + size * (x * Math.sin(facing) + y * Math.cos(facing)),
    ])
  }
  return points
}

function hexagon(cx, cy, radius, turn = 0) {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = turn + (index * Math.PI) / 3
    return [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]
  })
}

// Where the arm hands over to each tip.
const TIP_START = { kidneys: 0.94, helix: 0.74, tuft: 0.86, ring: 0.8, blade: 0.62, tablet: 0.8, fork: 0.82, chevron: 1 }

// The radius of the plate at the heart.
function heartRadius({ rings }) {
  return ROSETTE + 0.012 + rings * RING
}

/** The outline of the great snowflake, whose arms curve in like a star's. */
function starReach(x) {
  return Math.min(0.86 * x, 0.95 * (1 - x) ** 1.6 + 0.03)
}

/** The crystal of everyone together: a branch in every place. */
export function groupCrystal(places) {
  return {
    branches: Array.from({ length: places }, (_, place) => {
      const at = placeOnArm(place, places)
      return { place, at, length: starReach(at), barbs: 1 }
    }),
    spurs: [],
    tip: 'kidneys',
    rings: 20,
    stem: 0.022,
    flare: 1.8,
  }
}

/**
 * One arm as shapes, for six turned copies. A facet has `points`, the direction it leans
 * (`nx`, `ny`) and how far (`tilt`, 0 is flat). A line has `points` and a `weight`.
 * `heart: false` leaves out the plate, for a crystal that grows around a portrait.
 */
export function crystalArm(crystal, { fine = true, heart = true } = {}) {
  const facets = []
  const lines = []
  const facet = (points, nx, ny, tilt = 0.55, kind = 'ice') => facets.push({ points, nx, ny, tilt, kind })
  const both = (points, nx, ny, tilt, kind) => {
    facet(points, nx, ny, tilt, kind)
    facet(mirror(points), nx, -ny, tilt, kind)
  }
  const line = (points, weight = 1) => lines.push({ points, weight })
  const bothLines = (points, weight) => {
    line(points, weight)
    line(mirror(points), weight)
  }

  // A blade of ice from (x, y) along (dx, dy): two facets that meet at a ridge and end in the
  // 120 degree corner of a hexagonal crystal.
  const blade = (x, y, dx, dy, length, wide, end = wide, waist = 0.5) => {
    const px = -dy
    const py = dx
    const point = Math.min(length * 0.5, end * TAN30 * 1.6)
    for (const side of [1, -1]) {
      const at = (along, out) => [x + dx * along + px * out * side, y + dy * along + py * out * side]
      both([at(0, 0), at(0, wide), at(length * waist, wide), at(length - point, end), at(length, 0)], px * side, py * side)
    }
    if (fine) bothLines([[x, y], [x + dx * length, y + dy * length]], 0.5)
  }

  const core = heartRadius(crystal)
  const { stem } = crystal
  const from = heart ? core * 0.84 : PORTRAIT
  const tipStart = TIP_START[crystal.tip] ?? 1
  both([[from, 0], [from, stem], [tipStart - stem, stem * 0.86], [tipStart, 0]], 0, 1, 0.6)
  if (fine) line([[from, 0], [tipStart, 0]], 0.5)

  const all = [...crystal.branches, ...crystal.spurs].map(({ at }) => at).sort((a, b) => a - b)
  for (const branch of crystal.branches) {
    // Barbs stop short of the neighbours on either side.
    const after = all.find((at) => at > branch.at + 0.001)
    const before = all.findLast((at) => at < branch.at - 0.001)
    const outRoom = after === undefined ? 0.16 : (after - branch.at) * 0.78
    const inRoom = before === undefined ? 0.16 : (branch.at - before) * 0.78
    const room = Math.min(outRoom, inRoom)
    const wide = Math.min(stem * 0.74, room * 0.42)
    const end = Math.min(wide * crystal.flare, room * 0.5)
    blade(branch.at, 0, 0.5, ROOT3_2, branch.length, wide, end, 0.6)
    for (let barb = 0; barb < branch.barbs; barb += 1) {
      const share = branch.barbs === 1 ? 0.5 : 0.24 + (0.56 * barb) / (branch.barbs - 1)
      const x = branch.at + branch.length * share * 0.5
      const y = branch.length * share * ROOT3_2
      const grown = branch.length * (1 - share) * 0.5 + 0.012
      const edge = ((x * TAN30 - y) / (ROOT3_2 + 0.5 * TAN30)) * 0.9
      const thin = wide * 0.62
      const out = Math.min(grown, outRoom)
      const inward = Math.min(grown * 0.9, inRoom, edge)
      if (out > thin * 2.4) both([[x, y - thin], [x + out - thin, y - thin], [x + out, y], [x + out - thin, y + thin], [x, y + thin]], 0.5, -ROOT3_2, 0.4)
      if (inward > thin * 2.4) {
        const at = (along, side) => [x - 0.5 * along + ROOT3_2 * side, y + ROOT3_2 * along + 0.5 * side]
        both([at(0, -thin), at(inward - thin, -thin), at(inward, 0), at(inward - thin, thin), at(0, thin)], -ROOT3_2, -0.5, 0.4)
      }
    }
  }
  for (const spur of crystal.spurs) blade(spur.at, 0, 0.5, ROOT3_2, spur.length, stem * 0.42)

  // The investigator's own place: a small plate on their arm.
  if (crystal.own) facet(hexagon(crystal.own, 0, 0.03), 0, 0, 0, 'bright')

  // A hexagonal plate seen face on, with cut edges, open or solid in the middle.
  const plate = (cx, radius, inside, solid) => {
    const outer = hexagon(cx, 0, radius)
    const inner = hexagon(cx, 0, inside)
    for (let side = 0; side < 6; side += 1) {
      const angle = Math.PI / 6 + (side * Math.PI) / 3
      const next = (side + 1) % 6
      facet([outer[side], outer[next], inner[next], inner[side]], Math.cos(angle), Math.sin(angle), 0.6)
    }
    if (solid) facet(inner, 0, 0, 0, 'bright')
  }

  switch (crystal.tip) {
    case 'kidneys': {
      const right = kidney(0.945, 0.054, 0.055, -Math.PI / 2 + 0.2)
      both(right, 0.3, 1, 0.45, 'bright')
      break
    }
    case 'helix': {
      const strand = []
      for (let step = 0; step <= 20; step += 1) strand.push([0.74 + 0.26 * (step / 20), 0.036 * Math.sin((step / 20) * Math.PI * 2)])
      bothLines(strand, 1.9)
      for (const share of [0.12, 0.25, 0.38, 0.62, 0.75, 0.88]) {
        const y = Math.abs(0.036 * Math.sin(share * Math.PI * 2))
        line([[0.74 + 0.26 * share, -y], [0.74 + 0.26 * share, y]], 1.1)
      }
      break
    }
    case 'tuft': {
      // A glomerulus: five loops of capillary around the end of the arm.
      const loop = (angle) => Array.from({ length: 17 }, (_, step) => {
        const t = (step / 16) * Math.PI * 2
        const out = 0.056 - 0.05 * Math.cos(t)
        const aside = 0.036 * Math.sin(t) * (0.72 - 0.28 * Math.cos(t))
        return [0.888 + out * Math.cos(angle) - aside * Math.sin(angle), out * Math.sin(angle) + aside * Math.cos(angle)]
      })
      line(loop(0), 1.7)
      for (const turn of [1, 2]) bothLines(loop((turn * Math.PI * 2) / 5), 1.7)
      break
    }
    case 'ring':
      plate(0.9, 0.1, 0.064, false)
      break
    case 'tablet':
      plate(0.9, 0.1, 0.064, true)
      break
    case 'blade':
      both([[0.58, 0], [0.76, 0.044], [1, 0]], 0.1, 1, 0.6)
      if (fine) line([[0.58, 0], [1, 0]], 0.6)
      break
    case 'fork':
      blade(0.8, 0, 1, 0, 0.2, stem * 0.72)
      blade(0.8, 0, 0.5, ROOT3_2, 0.08, stem * 0.62)
      blade(0.84, 0.0693, 1, 0, 0.12, stem * 0.62)
      break
    default:
      for (const at of [0.9, 0.94, 0.975]) blade(at, 0, 0.5, ROOT3_2, (1.02 - at) * 0.8, stem * 0.5)
  }

  if (!heart) return { facets, lines }

  // A sixth of the plate, with a ring for each word, then one of the six kidneys.
  const wedge = (radius) => [[radius, 0], [radius * 0.5, radius * ROOT3_2]]
  const [a, b] = wedge(core)
  const [c, d] = wedge(core - 0.018)
  facet([[0, 0], c, d], 0, 0, 0, 'plate')
  facet([a, b, d, c], Math.cos(Math.PI / 6), 0.5, 0.62)
  if (fine) for (let ring = 0; ring < crystal.rings; ring += 1) line(wedge(ROSETTE + ring * RING), 0.7)
  facet(kidney(0.078 * ROOT3_2, 0.039, 0.039, Math.PI / 6 + Math.PI), Math.cos(Math.PI / 6), 0.5, 0.35, 'bright')
  return { facets, lines }
}
