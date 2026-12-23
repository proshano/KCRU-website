// The instruments, made from scratch as arrays of samples. Pure arithmetic: no Web Audio and no files.
// Each sound is made once and then played as a recording, which costs a phone far less than live oscillators.

function randomFrom(seed) {
  let state = Math.round(seed) >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Adds one partial that dies away: `fade` is the time in seconds until it is a thousandth as loud. */
function ring(out, rate, frequency, level, fade, phase = 0) {
  if (frequency > 0.45 * rate || frequency > 16000) return
  // A decaying sine is a point going round and inward. Turning the point is much cheaper than calling Math.sin.
  const angle = (2 * Math.PI * frequency) / rate
  const shrink = Math.exp(-6.9078 / (fade * rate))
  const turn = Math.cos(angle) * shrink
  const lift = Math.sin(angle) * shrink
  let x = Math.cos(phase) * level
  let y = Math.sin(phase) * level
  const end = Math.min(out.length, Math.ceil(1.2 * fade * rate))
  for (let i = 0; i < end; i += 1) {
    out[i] += y
    const next = y * turn + x * lift
    x = x * turn - y * lift
    y = next
  }
}

/** A breath of noise at the very start: the pin leaving the tine, the finger leaving the string. */
function touch(out, rate, level, seconds, seed) {
  const random = randomFrom(seed)
  let low = 0
  let lower = 0
  for (let i = 0; i < 8 * seconds * rate; i += 1) {
    low += (2 * random() - 1 - low) * 0.5
    lower += (low - lower) * 0.1
    out[i] += (low - lower) * level * Math.exp(-i / (seconds * rate))
  }
}

/** Opens and closes a sound gently, so that neither end clicks. */
function trim(out, rate, attack, release) {
  const a = Math.round(attack * rate)
  const r = Math.round(release * rate)
  for (let i = 0; i < a; i += 1) out[i] *= i / a
  for (let i = 0; i < r; i += 1) out[out.length - 1 - i] *= i / r
  return out
}

/**
 * One steel tine of the music box, in two layers. The body is almost a pure tone: three partials a fraction of a hertz
 * apart, so that it shimmers as it fades. The strike is the plink on top, partials two and three octaves up and one that
 * belongs to a steel bar held at one end (6.27 times the tone). A soft note gets little of it, a loud one all of it.
 */
export function tine(frequency, rate) {
  const long = 4 * Math.min(1.35, Math.max(0.42, Math.sqrt(700 / frequency)))
  const soft = Math.min(1.3, (900 / frequency) ** 0.6)
  const body = new Float32Array(Math.ceil(Math.min(4.2, long) * rate))
  ring(body, rate, frequency, 0.42, 0.2 * long)
  ring(body, rate, frequency - 0.22, 0.44, long)
  ring(body, rate, frequency + 0.31, 0.14, 0.9 * long)
  ring(body, rate, 2.001 * frequency, 0.08, 0.45 * long)
  const strike = new Float32Array(Math.ceil(0.9 * rate))
  ring(strike, rate, 4.004 * frequency, 0.18 * soft, 0.2 * long)
  ring(strike, rate, 8.11 * frequency, 0.05 * soft, 0.14 * long)
  ring(strike, rate, 6.27 * frequency, 0.09 * soft, 0.12 * long)
  for (const [wood, level] of [[196, 0.05], [331, 0.04], [547, 0.03]]) ring(strike, rate, wood, level, 0.06)
  touch(strike, rate, 0.12, 0.0016, frequency)
  return { body: trim(body, rate, 0.0009, 0.08), strike: trim(strike, rate, 0.0006, 0.05) }
}

/** A harp string, plucked a fifth of the way along, with two slightly different tunings that drift apart as it fades. */
export function harp(frequency, rate) {
  const out = new Float32Array(Math.ceil(3.2 * rate))
  const long = 3.2 * (220 / frequency) ** 0.4
  for (let n = 1; n <= 24; n += 1) {
    const partial = n * frequency * Math.sqrt(1 + 0.0003 * n * n)
    const level = (Math.abs(Math.sin(0.21 * n * Math.PI)) * n ** -1.5) / (1 + (partial / 4500) ** 2)
    const fade = long / (1 + 0.5 * (n - 1))
    ring(out, rate, 1.0004 * partial, 0.5 * level, fade)
    ring(out, rate, 0.9994 * partial, 0.3 * level, 1.2 * fade, 1)
  }
  for (const [wood, level] of [[108, 0.05], [205, 0.05], [390, 0.03]]) ring(out, rate, wood, level, 0.12)
  touch(out, rate, 0.3, 0.004, frequency)
  return trim(out, rate, 0.003, 0.2)
}

const near = (frequency, center, width, gain) => 1 + gain * Math.exp(-((Math.log2(frequency / center) / width) ** 2))

/** What sets one group of players apart: how many, how far apart in tune (cents), their vibrato, how much each one swells, and their overtones. */
export const STRINGS = {
  players: 8, cents: 28, vibrato: { hertz: 6.2, cents: 3 }, swell: 0.6,
  // The bumps are the wood of a violin, which is most of what tells a bowed string from an organ.
  overtone: (n, f) => (n ** -0.7 * near(f, 280, 0.35, 0.8) * near(f, 460, 0.3, 0.7) * near(f, 1300, 0.4, -0.3) * near(f, 2600, 0.45, 1.2)) / (1 + (f / 4200) ** 3),
}
export const LOW_STRINGS = {
  players: 4, cents: 9, vibrato: { hertz: 4.8, cents: 4 }, swell: 0.35,
  overtone: (n, f) => (n ** -1.05 * near(f, 200, 0.6, 0.6)) / (1 + (f / 1200) ** 2),
}

/**
 * A group of players holding one note, as a loop. Whatever each player does, vibrato and swelling included, is
 * rounded to fit the loop a whole number of times, so the end runs into the beginning without a seam.
 */
export function players(frequency, rate, { players: many, cents, vibrato, swell, overtone }, size = 65536) {
  const seconds = size / rate
  const whole = (hertz) => Math.max(1, Math.round(hertz * seconds))
  const random = randomFrom(100 * frequency)
  const period = 2048
  const wave = new Float32Array(period + 1)
  for (let n = 1; n <= 40 && n * frequency < 0.45 * rate; n += 1) {
    const level = overtone(n, n * frequency)
    const phase = 0.7 * n + 1.2 * random()
    for (let i = 0; i < period; i += 1) wave[i] += level * Math.sin((2 * Math.PI * n * i) / period + phase)
  }
  wave[period] = wave[0]
  const out = new Float32Array(size)
  for (let p = 0; p < many; p += 1) {
    const off = (many === 1 ? 0 : (2 * p) / (many - 1) - 1) * cents + 0.4 * cents * (random() - 0.5)
    const step = whole(frequency * 2 ** (off / 1200)) / size
    const shakes = whole(vibrato.hertz * (0.88 + 0.24 * random()))
    const depth = ((2 ** ((vibrato.cents * (0.7 + 0.6 * random())) / 1200) - 1) * frequency * seconds) / shakes
    const swells = whole(0.35 + 0.9 * random())
    // Two slow sines, turned like the partials above.
    const [ca, sa] = [Math.cos((2 * Math.PI * shakes) / size), Math.sin((2 * Math.PI * shakes) / size)]
    const [cb, sb] = [Math.cos((2 * Math.PI * swells) / size), Math.sin((2 * Math.PI * swells) / size)]
    const [pa, pb] = [2 * Math.PI * random(), 2 * Math.PI * random()]
    let [ax, ay, bx, by] = [Math.cos(pa), Math.sin(pa), Math.cos(pb), Math.sin(pb)]
    const start = 8 + random()
    for (let i = 0; i < size; i += 1) {
      const turns = start + i * step + depth * ay
      const x = (turns - Math.floor(turns)) * period
      const at = x | 0
      out[i] += (wave[at] + (wave[at + 1] - wave[at]) * (x - at)) * (1 + swell * by)
      const a = ay * ca + ax * sa; ax = ax * ca - ay * sa; ay = a
      const b = by * cb + bx * sb; bx = bx * cb - by * sb; by = b
    }
  }
  let power = 0
  for (const sample of out) power += sample * sample
  const scale = 0.2 / Math.sqrt(power / size)
  for (let i = 0; i < size; i += 1) out[i] *= scale
  return out
}

// Echoes that arrive at random strengthen some pitches and weaken others, for a plucked string by up to 6 dB, and a tune
// played in such a room sounds clumsy. These two sides were picked out of 150,000 random ones because together they treat
// the notes of this piece alike. If the keynote in player.js changes, they are no better than any other two.
const WALLS = [
  { seed: 28629, echoes: [[0.011, -0.7], [0.019, 0.56], [0.041, 0.36], [0.059, 0.25]] },
  { seed: 147804, echoes: [[0.013, 0.7], [0.023, -0.5], [0.037, 0.38], [0.053, -0.28]] },
]

/** The room, as what comes back from its walls after a clap: a little different on each side, darker as it fades, and without the rumble. */
export function room(rate, seconds = 2.6) {
  // Made at one rate and then brought to that of the device, so that it is the same room everywhere.
  const own = 36000
  const step = own / rate
  return WALLS.map(({ seed, echoes }) => {
    const random = randomFrom(seed)
    const tail = new Float32Array(Math.ceil(seconds * own) + 2)
    let [first, second, rumble, open, level] = [0, 0, 0, 0, 0]
    for (let i = 0; i < seconds * own; i += 1) {
      if (i % 32 === 0) {
        const t = i / own
        open = 0.12 + 0.57 * Math.exp(-t / 0.42)
        level = (0.0372 * (1 - Math.exp(-t / 0.018)) * Math.exp((-7.5 * t) / seconds)) / Math.sqrt(open)
      }
      first += (2 * random() - 1 - first) * open
      second += (first - second) * Math.min(0.99, 1.6 * open)
      rumble += (second - rumble) * 0.03 // what lies below 170 hertz, which is left out
      tail[i] = (second - rumble) * level
    }
    const out = new Float32Array(Math.ceil(seconds * rate))
    for (let i = 0; i < out.length; i += 1) {
      const at = Math.floor(i * step)
      out[i] = (tail[at] + (tail[at + 1] - tail[at]) * (i * step - at)) * step
    }
    for (const [at, strength] of echoes) out[Math.round(at * rate)] += 0.0311 * strength
    return out
  })
}
