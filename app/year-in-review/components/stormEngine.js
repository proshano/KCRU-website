import { seededRandom } from '@/lib/snowCrystal'
import { buildGreatFlake, fillNumber, packDisc, packEqual, settleBetween } from './formations'
import { createIce, paintCrystal } from './ice'

// The storm behind the holiday letter: one snowflake for each paper, on a canvas that stays
// put while the letter scrolls over it. The page says where flakes belong with attributes:
//
//   data-flake="12"            the flake of paper 12 fills this element while it is in view
//   data-formation="storm"     free snowfall at full strength, with the faces in it
//   data-formation="number"    each [data-number] inside is spelled with flakes, from the
//                              papers of its data-year, or all of them
//   data-formation="journals"  papers gather in the [data-journal] that published them
//   data-formation="people"    shared papers float between the [data-face] of their authors,
//                              which the page draws; the storm only makes them glow
//   data-formation="subjects"  papers gather in the [data-subject] they belong to
//   data-formation="one"       everything becomes one snowflake
//   data-hush                  snow behind this element is faint, so its text stays easy to read
//
// On the cover the closest snow and the faces fall in front of the page, on a second canvas.
// The formation closest to the middle of the screen wins and gets `data-active`, then
// `data-settled` once its flakes have arrived. Everything else keeps falling.

const SMALL = 64
const LARGE = 208
const HUGE = 460
const LAMP = [-0.55, 0.7]

const mix = (a, b, t) => a + (b - a) * t
const ease = (rate, dt) => 1 - Math.exp(-rate * dt)

function newCanvas(size) {
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  return canvas
}

export function createStorm({ canvas, front, dawn, root, crystals, papers, photos, still, onCatch }) {
  const ctx = canvas.getContext('2d')
  const veil = front.getContext('2d')
  const random = seededRandom('storm')
  const font = getComputedStyle(root).fontFamily

  let width = 0
  let height = 0
  let dpr = 1
  let grain = 1
  let origin = { x: 0, y: 0 }
  let frame = 0
  let last = 0
  let scrolled = window.scrollY
  let strength = 1
  let active = null
  let arrived = 0
  let chosen = null
  let caught = null
  let pinned = false
  let dirty = true
  let lit = false
  const pointer = { x: -1e4, y: -1e4, at: 0, mouse: false }
  const layouts = new Map()
  const boxes = new Map()
  const slots = new Map()

  // ---- Pictures ---------------------------------------------------------------------------

  const small = new Array(crystals.length)
  const large = new Array(crystals.length)
  const huge = new Map()

  function glassPicture(index, size, detail) {
    const picture = newCanvas(size)
    const context = picture.getContext('2d')
    context.translate(size / 2, size / 2)
    const ice = createIce(crystals[index], { detail })
    ice.draw(context, size, { lamp: LAMP })
    ice.free()
    return picture
  }

  function smallPicture(index) {
    const picture = newCanvas(SMALL)
    const context = picture.getContext('2d')
    context.translate(SMALL / 2, SMALL / 2)
    paintCrystal(context, crystals[index], SMALL / 2 - 1, { fine: false, strength: 1.35 })
    return picture
  }

  let budget = 0
  function pictureOf(index, diameter) {
    if (!small[index]) {
      if (budget <= 0) return null
      budget -= 1
      small[index] = smallPicture(index)
    }
    if (diameter <= 58) return small[index]
    if (diameter > LARGE * 0.8) {
      if (!huge.has(index) && budget > 0) {
        budget -= 6
        huge.set(index, glassPicture(index, HUGE, 512))
      }
      if (huge.has(index)) return huge.get(index)
    }
    if (!large[index] && budget > 0) {
      budget -= 2.5
      large[index] = glassPicture(index, LARGE, 256)
    }
    return large[index] || small[index]
  }

  const halo = newCanvas(128)
  {
    const context = halo.getContext('2d')
    const glow = context.createRadialGradient(64, 64, 4, 64, 64, 64)
    glow.addColorStop(0, 'rgba(255, 214, 140, 0.95)')
    glow.addColorStop(0.35, 'rgba(255, 190, 110, 0.38)')
    glow.addColorStop(1, 'rgba(255, 170, 90, 0)')
    context.fillStyle = glow
    context.fillRect(0, 0, 128, 128)
  }

  const portraits = photos.map((source) => {
    const picture = newCanvas(180)
    const context = picture.getContext('2d')
    context.fillStyle = '#cdb8ea'
    context.arc(90, 90, 82, 0, Math.PI * 2)
    context.fill()
    if (source) {
      const image = new Image()
      image.decoding = 'async'
      image.onload = () => {
        context.save()
        context.beginPath()
        context.arc(90, 90, 82, 0, Math.PI * 2)
        context.clip()
        context.drawImage(image, 8, 8, 164, 164)
        context.restore()
        context.lineWidth = 5
        context.strokeStyle = 'rgba(255,255,255,0.92)'
        context.beginPath()
        context.arc(90, 90, 84, 0, Math.PI * 2)
        context.stroke()
        request()
      }
      image.src = source
    }
    return picture
  })

  // ---- Flakes -----------------------------------------------------------------------------

  const makeFlake = (kind, index) => {
    const near = random()
    return {
      kind,
      index,
      x: random(),
      y: random(),
      vx: 0,
      vy: 0,
      // Most flakes are far away, and a few pass close by.
      depth: kind === 'face' ? 0.62 + random() * 0.2 : near ** 1.9,
      close: kind === 'paper' && near > 0.955,
      phase: random() * Math.PI * 2,
      sway: 0.25 + random() * 0.4,
      turn: random() * Math.PI,
      spin: (random() - 0.5) * 0.5,
      tumble: random() * Math.PI * 2,
      r: 0,
      alpha: 0,
      flash: 0,
      goal: null,
      wait: 0,
    }
  }
  const flakes = papers.map((_, index) => makeFlake('paper', index))
  const faces = photos.map((_, index) => makeFlake('face', index))
  const all = [...flakes, ...faces]

  function freeRadius(flake) {
    if (flake.kind === 'face') return 27 * grain
    return (flake.close ? 30 + flake.phase * 2.6 : mix(5, 17, flake.depth)) * grain
  }

  // ---- Where the page wants them ----------------------------------------------------------

  function boxOf(element) {
    let box = boxes.get(element)
    if (!box) {
      const rect = element.getBoundingClientRect()
      box = { x: rect.left - origin.x, y: rect.top - origin.y, width: rect.width, height: rect.height }
      boxes.set(element, box)
    }
    return box
  }

  const place = (element, [dx, dy], r, slot = false) => ({ element, dx, dy, r, slot })

  const builders = {
    number(element) {
      const goals = new Map()
      const numbers = [...element.querySelectorAll('[data-number]')].map((anchor) => {
        const box = boxOf(anchor)
        const members = flakes.filter(({ index }) => !anchor.dataset.year || papers[index].year === Number(anchor.dataset.year))
        return { anchor, box, members, ...fillNumber(anchor.dataset.number, members.length, box.width, box.height, font) }
      })
      // The same flakes in every number, so a larger number means more papers.
      const radius = Math.min(...numbers.map((number) => number.radius))
      for (const { anchor, box, members, points, radius: own } of numbers) {
        const size = radius / own
        points.forEach(([x, y], order) => {
          const point = [box.width / 2 + (x - box.width / 2) * size, box.height + (y - box.height) * size]
          goals.set(members[order], place(anchor, point, radius * 1.42))
        })
      }
      return goals
    },
    subjects(element) {
      const goals = new Map()
      const groups = [...element.querySelectorAll('[data-subject]')].map((anchor) => ({
        anchor,
        box: boxOf(anchor),
        members: flakes
          .filter(({ index }) => papers[index].subject === Number(anchor.dataset.subject))
          .sort((a, b) => papers[b.index].team.length - papers[a.index].team.length || a.index - b.index),
      }))
      // One size for every group, so a larger cloud means more papers.
      const spacing = Math.min(...groups.map(({ box, members }) => Math.min(box.width, box.height) / 1.36 / Math.sqrt(members.length + 3)), 46)
      for (const { anchor, box, members } of groups) {
        // The paper with the most of us sits in the middle, large enough to show its tips.
        packDisc(members.length, box.width, box.height, spacing).forEach((point, order) => {
          goals.set(members[order], place(anchor, point, spacing * (order ? 0.56 : 1.3)))
        })
      }
      return goals
    },
    journals(element) {
      const goals = new Map()
      for (const anchor of element.querySelectorAll('[data-journal]')) {
        const box = boxOf(anchor)
        const members = flakes.filter(({ index }) => papers[index].shelf === Number(anchor.dataset.journal))
        const { points, radius } = packEqual(members.length, box.width, box.height)
        // Few enough to draw in glass at any size.
        points.forEach((point, order) => goals.set(members[order], { ...place(anchor, point, radius), glass: true }))
      }
      return goals
    },
    people(element) {
      const goals = new Map()
      const box = boxOf(element)
      const seats = [...element.querySelectorAll('[data-face]')]
      const spots = []
      let faceRadius = 0
      for (const seat of seats) {
        const at = boxOf(seat)
        const person = Number(seat.dataset.face)
        spots[person] = [at.x - box.x + at.width / 2, at.y - box.y + at.height / 2]
        faceRadius = at.width / 2
        if (faces[person]) goals.set(faces[person], place(element, spots[person], at.width * 0.535))
      }
      const shared = flakes.filter(({ index }) => papers[index].team.length > 1)
      const settled = settleBetween(shared.map(({ index }) => papers[index].team), spots, {
        radiusOf: (team) => box.width * (0.02 + 0.0034 * Math.min(team.length, 11)),
        faceRadius,
        center: [box.width / 2, box.height / 2],
        reach: box.width * 0.375 - faceRadius,
      })
      settled.forEach(({ point, radius }, order) => goals.set(shared[order], place(element, point, radius)))
      return goals
    },
    one(element) {
      const goals = new Map()
      const box = boxOf(element)
      const { points, radius } = buildGreatFlake(flakes.length, box.width, box.height)
      points.forEach((point, order) => goals.set(flakes[order], place(element, point, radius)))
      return goals
    },
    storm: () => new Map(),
  }

  function layoutOf(element) {
    const box = boxOf(element)
    const known = layouts.get(element)
    if (known && known.width === box.width && known.height === box.height) return known.goals
    const goals = (builders[element.dataset.formation] || builders.storm)(element)
    layouts.set(element, { width: box.width, height: box.height, goals })
    return goals
  }

  // The formation nearest the middle of the screen, if enough of it shows.
  function findActive() {
    let best = null
    let nearest = Infinity
    for (const element of root.querySelectorAll('[data-formation]')) {
      const box = boxOf(element)
      const shown = Math.min(height, box.y + box.height) - Math.max(0, box.y)
      if (!box.height || shown < Math.min(box.height, height) * 0.42) continue
      const away = Math.abs(box.y + box.height / 2 - height / 2)
      if (away < nearest) {
        nearest = away
        best = element
      }
    }
    return best
  }

  function assign() {
    const element = findActive()
    if (element !== active) {
      active?.removeAttribute('data-active')
      active?.removeAttribute('data-settled')
      element?.setAttribute('data-active', '')
      active = element
      arrived = 0
    }
    const goals = new Map(element ? layoutOf(element) : [])
    const claims = new Map()
    for (const [slot, index] of slots) {
      const box = boxOf(slot)
      if (!box.width || box.y > height * 1.08 || box.y + box.height < height * -0.08) continue
      const away = Math.abs(box.y + box.height / 2 - height / 2)
      if (claims.has(index) && claims.get(index).away <= away) continue
      claims.set(index, { away, goal: place(slot, [box.width / 2, box.height / 2], box.width * 0.5, true) })
    }
    for (const [index, { goal }] of claims) goals.set(flakes[index], goal)
    for (const flake of all) {
      const goal = goals.get(flake) || null
      const moved = goal?.element !== flake.goal?.element || (goal && (goal.dx !== flake.goal.dx || goal.dy !== flake.goal.dy))
      if (moved) flake.wait = still || flake.kind === 'face' ? 0 : goal?.slot ? random() * 0.15 : random() * 0.55
      flake.goal = goal
    }
  }

  // ---- Movement ---------------------------------------------------------------------------

  const hushes = []

  function hushAt(x, y) {
    let quiet = 1
    for (const box of hushes) {
      const outX = Math.max(box.x - x, 0, x - box.x - box.width)
      const outY = Math.max(box.y - y, 0, y - box.y - box.height)
      quiet = Math.min(quiet, 0.14 + 0.86 * Math.min(1, Math.hypot(outX, outY) / 70))
    }
    return quiet
  }

  // Somewhere along the top that is clear of text, so nobody's face falls behind the title.
  function clearSpot(edge) {
    let x = random() * width
    for (let tries = 0; tries < 12 && hushes.some((box) => x > box.x - edge - 40 && x < box.x + box.width + edge); tries += 1) x = random() * width
    return x
  }

  function moveFree(flake, dt, now, glide) {
    const face = flake.kind === 'face'
    const r = freeRadius(flake)
    const falling = mix(15, 58, flake.depth) * (flake.close ? 1.7 : 1) * grain
    const wind = Math.sin(now * 0.00013) * 14 + Math.sin(now * 0.001 * flake.sway + flake.phase) * 13
    if (!still) {
      flake.vx += (wind * (face ? 0.35 : 0.4 + flake.depth) - flake.vx) * ease(1.7, dt)
      flake.vy += (falling - flake.vy) * ease(1.7, dt)
      flake.x += flake.vx * dt
      flake.y += flake.vy * dt
    }
    // The snow belongs to the page a little, so it drifts when the reader scrolls.
    flake.y -= glide * mix(0.12, 0.6, flake.depth)
    const edge = r + 8
    if (flake.y > height + edge || flake.y < -edge) {
      // Keeps how far it had gone, so a long scroll does not line the snow up at an edge.
      const loop = height + edge * 2
      flake.y = ((((flake.y + edge) % loop) + loop) % loop) - edge
      flake.x = face ? clearSpot(edge) : random() * width
    }
    if (flake.x > width + edge) flake.x = -edge
    else if (flake.x < -edge) flake.x = width + edge
    flake.tumble += dt * flake.sway * 1.5
    const quiet = hushAt(flake.x, flake.y)
    const shown = face
      ? strength * Math.max(0, quiet * 1.4 - 0.4)
      : mix(0.26, 0.92, flake.depth) * mix(0.3, 1, strength) * (flake.close ? 0.5 : 1) * quiet
    flake.alpha += (shown - flake.alpha) * (still ? 1 : ease(3, dt))
    flake.r += (r * mix(0.8, 1, strength) - flake.r) * (still ? 1 : ease(3, dt))
  }

  function moveToGoal(flake, dt) {
    const { goal } = flake
    const box = boxOf(goal.element)
    const tx = box.x + goal.dx
    const ty = box.y + goal.dy
    if (flake.kind === 'face') {
      // The page draws a face in its seat. A second one here would drift off with the snow.
      Object.assign(flake, { x: tx, y: ty, vx: 0, vy: 0, r: goal.r, alpha: 0 })
      return 0
    }
    if (still) {
      flake.x = tx
      flake.y = ty
      flake.r = goal.r
      flake.alpha = 1
      return 0
    }
    const dx = tx - flake.x
    const dy = ty - flake.y
    const away = Math.hypot(dx, dy)
    // A spring that pulls no harder from far away, with a sideways push that makes a swirl.
    const pull = away > 230 ? 230 / away : 1
    const curl = away > 24 ? 5.5 * pull : 0
    flake.vx += ((dx * pull * 30 - dy * curl) - flake.vx * 9.2) * dt
    flake.vy += ((dy * pull * 30 + dx * curl) - flake.vy * 9.2) * dt
    flake.x += flake.vx * dt
    flake.y += flake.vy * dt
    flake.r += (goal.r - flake.r) * ease(5, dt)
    flake.alpha += (1 - flake.alpha) * ease(6, dt)
    return away
  }

  function step(now) {
    const dt = Math.min(0.034, last ? (now - last) / 1000 : 0.016)
    last = now
    const glide = window.scrollY - scrolled
    scrolled = window.scrollY

    const before = new Map()
    for (const flake of all) if (flake.goal && !before.has(flake.goal.element)) before.set(flake.goal.element, boxes.get(flake.goal.element)?.y)
    boxes.clear()
    const rect = canvas.getBoundingClientRect()
    origin = { x: rect.left, y: rect.top }
    if (glide || dirty) assign()
    dirty = false
    hushes.length = 0
    for (const element of root.querySelectorAll('[data-hush]')) {
      const box = boxOf(element)
      if (box.y < height && box.y + box.height > 0) hushes.push(box)
    }
    // Dawn comes up over the last screen and a half.
    const left = boxOf(root)
    const light = Math.max(0, Math.min(1, 1 - (left.y + left.height - height) / (height * 1.5)))
    if (dawn) dawn.style.opacity = (light * light * (3 - 2 * light)).toFixed(3)
    const kind = active?.dataset.formation
    strength += ((kind === 'storm' ? 1 : 0) - strength) * (still ? 1 : ease(1.8, dt))

    let total = 0
    let bound = 0
    lit = false
    for (const flake of all) {
      flake.flash *= Math.exp(-1.9 * dt)
      if (flake.flash > 0.02) lit = true
      if (flake.goal && flake.wait > 0) flake.wait -= dt
      if (flake.goal && flake.wait <= 0) {
        // Carry the flake along with the part of the page it sits on.
        const was = before.get(flake.goal.element)
        if (was !== undefined) flake.y += boxOf(flake.goal.element).y - was
        total += moveToGoal(flake, dt)
        bound += 1
        flake.tumble *= Math.exp(-3 * dt)
      } else {
        moveFree(flake, dt, now, glide)
      }
      if (!still) flake.turn += flake.spin * dt * (flake.goal ? 0.35 : 1)
    }
    // Settled snow catches the light here and there.
    if (!still && (kind === 'number' || kind === 'one') && arrived > 0.25 && random() < dt * 7) {
      const flake = flakes[Math.floor(random() * flakes.length)]
      flake.flash = Math.max(flake.flash, 0.42)
    }
    if (active && kind !== 'storm') {
      arrived = bound && total / bound < 7 ? arrived + dt : 0
      if ((arrived > 0.25 || still) && !active.hasAttribute('data-settled')) active.setAttribute('data-settled', '')
    }
  }

  // ---- Drawing ----------------------------------------------------------------------------

  function dimmed(flake) {
    if (chosen === null || active?.dataset.formation !== 'people') return 1
    if (flake.kind === 'face') return 1
    return flake.goal && papers[flake.index].team.includes(chosen) ? 1 : 0.13
  }

  function glowOf(flake) {
    let glow = flake.flash
    if (caught && caught.kind === flake.kind && caught.index === flake.index) glow = Math.max(glow, 0.9)
    if (chosen !== null && active?.dataset.formation === 'people' && flake.kind === 'paper' && flake.goal && papers[flake.index].team.includes(chosen)) {
      glow = Math.max(glow, 0.5)
    }
    return glow
  }

  function drawFlake(flake, target = ctx, dx = 0, dy = 0) {
    const seated = flake.kind === 'face' && flake.goal
    const alpha = flake.alpha * dimmed(flake)
    if ((alpha < 0.012 && !seated) || flake.r < 0.5) return
    const glow = glowOf(flake)
    const r = flake.r * (1 + flake.flash * (flake.kind === 'face' ? 0.3 : 1.1) + (caught?.kind === flake.kind && caught.index === flake.index ? 0.28 : 0))
    if (flake.y < -r || flake.y > height + r || flake.x < -r || flake.x > width + r) return
    // The closest flakes are drawn from the small picture, which leaves them out of focus.
    const diameter = flake.close && !flake.goal ? 0 : Math.max(r * 2 * dpr, flake.goal?.glass ? 59 : 0)
    const picture = flake.kind === 'face' ? portraits[flake.index] : pictureOf(flake.index, diameter)
    if (!picture) return
    const x = (flake.x + dx) * dpr
    const y = (flake.y + dy) * dpr
    if (glow > 0.03) {
      target.setTransform(dpr, 0, 0, dpr, x, y)
      target.globalAlpha = Math.min(1, glow * 1.3)
      target.drawImage(halo, r * -2, r * -2, r * 4, r * 4)
    }
    if (seated) return
    const turn = flake.kind === 'face' ? Math.sin(flake.turn) * 0.12 : flake.turn
    const squash = flake.kind === 'face' ? 1 : 0.62 + 0.38 * Math.abs(Math.cos(flake.tumble))
    const cos = Math.cos(turn) * dpr
    const sin = Math.sin(turn) * dpr
    target.setTransform(cos, sin, -sin * squash, cos * squash, x, y)
    target.globalAlpha = Math.min(1, alpha + glow * 0.4)
    target.drawImage(picture, -r, -r, r * 2, r * 2)
  }

  function drawThreads() {
    if (chosen === null || active?.dataset.formation !== 'people') return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.strokeStyle = '#ffd591'
    ctx.lineWidth = 1.1
    ctx.globalAlpha = 0.3
    ctx.beginPath()
    for (const flake of flakes) {
      if (!flake.goal || !papers[flake.index].team.includes(chosen)) continue
      for (const person of papers[flake.index].team) {
        const face = faces[person]
        if (!face) continue
        ctx.moveTo(flake.x, flake.y)
        ctx.lineTo(face.x, face.y)
      }
    }
    ctx.stroke()
  }

  let veiled = false

  function draw() {
    budget = 9
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    // The cover's own canvas scrolls away with it. What falls below its edge moves behind.
    const cover = boxOf(front)
    const edge = strength > 0.02 ? cover.y + cover.height : 0
    if (veiled) {
      veil.setTransform(1, 0, 0, 1, 0, 0)
      veil.clearRect(0, 0, front.width, front.height)
    }
    veiled = edge > 0
    const ahead = (flake) => veiled && !flake.goal && (flake.close || flake.kind === 'face') && flake.y - flake.r < edge
    // One that crosses the edge needs both canvases.
    const behind = (flake) => !ahead(flake) || flake.y + flake.r > edge
    for (const flake of flakes) if (!flake.goal && behind(flake)) drawFlake(flake)
    drawThreads()
    for (const flake of flakes) if (flake.goal) drawFlake(flake)
    for (const face of faces) if (behind(face)) drawFlake(face)
    for (const flake of all) if (ahead(flake)) drawFlake(flake, veil, -cover.x, -cover.y)
  }

  // Spare time goes into what comes later: the shapes further down, then the sharp pictures
  // that a large, fine screen needs for them.
  let prepared = 0
  function prepare() {
    const shapes = root.querySelectorAll('[data-formation]')
    if (prepared < shapes.length) layoutOf(shapes[prepared])
    else {
      const index = prepared - shapes.length
      if (width * dpr > 1900 && dpr > 1.3 && index < crystals.length && !large[index]) large[index] = glassPicture(index, LARGE, 256)
    }
    prepared += 1
  }

  function run(now) {
    frame = 0
    if (!width) return
    const began = performance.now()
    step(now)
    draw()
    if (prepared < crystals.length + 12 && budget > 5 && performance.now() - began < 5) prepare()
    if (!still || lit || budget < 9) request()
  }

  function request() {
    if (!frame) frame = requestAnimationFrame(run)
  }

  // ---- Catching ---------------------------------------------------------------------------

  function flakeAt(x, y) {
    let best = null
    let nearest = Infinity
    for (const flake of all) {
      if (flake.alpha * dimmed(flake) < 0.1) continue
      const away = Math.hypot(flake.x - x, flake.y - y)
      if (away > Math.max(flake.r, 13) || away >= nearest) continue
      nearest = away
      best = flake
    }
    return best
  }

  function setCaught(flake, pin) {
    const same = (flake?.kind === caught?.kind) && (flake?.index === caught?.index)
    if (same && pin === pinned) return
    caught = flake ? { kind: flake.kind, index: flake.index } : null
    pinned = Boolean(flake && pin)
    root.style.cursor = flake ? 'pointer' : ''
    onCatch(caught ? { ...caught, pinned } : null)
    request()
  }

  const isControl = (target) => target instanceof Element && target.closest('a, button, input, label, summary, [data-control]')

  function onMove(event) {
    const x = event.clientX - origin.x
    const y = event.clientY - origin.y
    const now = event.timeStamp
    const gap = Math.max(8, now - pointer.at)
    pointer.mouse = event.pointerType === 'mouse'
    if (pointer.mouse && gap < 120 && !still) {
      // A quick hand stirs the snow it passes through.
      const vx = ((x - pointer.x) / gap) * 1000
      const vy = ((y - pointer.y) / gap) * 1000
      const speed = Math.hypot(vx, vy)
      if (speed > 320) {
        for (const flake of all) {
          const away = Math.hypot(flake.x - x, flake.y - y)
          if (away > 110) continue
          const push = (1 - away / 110) * 0.3 * Math.min(1, 1500 / speed)
          flake.vx += vx * push
          flake.vy += vy * push
        }
      }
    }
    pointer.x = x
    pointer.y = y
    pointer.at = now
    if (!pointer.mouse || pinned) return
    const slot = event.target instanceof Element ? event.target.closest('[data-flake]') : null
    if (slot) setCaught(flakes[Number(slot.dataset.flake)], false)
    else setCaught(isControl(event.target) ? null : flakeAt(x, y), false)
  }

  function onClick(event) {
    if (isControl(event.target) || String(window.getSelection())) return
    setCaught(flakeAt(event.clientX - origin.x, event.clientY - origin.y), true)
  }

  function onLeave() {
    if (!pinned) setCaught(null, false)
  }

  // ---- Set up -----------------------------------------------------------------------------

  function resize() {
    const rect = canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const first = !width
    const stretchX = width ? rect.width / width : rect.width
    const stretchY = height ? rect.height / height : rect.height
    width = rect.width
    height = rect.height
    // Sharp, but never more pixels than a laptop screen has.
    dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(5.2e6 / (width * height)))
    for (const layer of [canvas, front]) {
      layer.width = Math.round(width * dpr)
      layer.height = Math.round(height * dpr)
    }
    grain = Math.max(0.68, Math.min(1.15, Math.sqrt(width * height) / 1080))
    if (first || Math.abs(stretchX - 1) > 0.02) {
      for (const flake of all) {
        flake.x *= stretchX
        flake.y *= stretchY
      }
      layouts.clear()
    }
    if (first) {
      boxes.clear()
      origin = { x: rect.left, y: rect.top }
      hushes.push(...[...root.querySelectorAll('[data-hush]')].map(boxOf).filter((box) => box.y < height))
      for (const face of faces) face.x = clearSpot(30)
    }
    dirty = true
    request()
  }

  function findSlots() {
    slots.clear()
    for (const slot of root.querySelectorAll('[data-flake]')) slots.set(slot, Number(slot.dataset.flake))
    dirty = true
  }

  function onScroll() {
    // The page moves on under a pointer at rest, so a card that only hovering opened closes.
    if (!pinned) setCaught(null, false)
    request()
  }
  const observer = new ResizeObserver(() => {
    layouts.clear()
    resize()
  })
  findSlots()
  observer.observe(canvas)
  observer.observe(root)
  window.addEventListener('scroll', onScroll, { passive: true })
  root.addEventListener('pointermove', onMove, { passive: true })
  root.addEventListener('pointerleave', onLeave)
  root.addEventListener('click', onClick)
  // The numbers are spelled in the page's own typeface, so measure again once it has loaded.
  document.fonts?.ready.then(() => {
    layouts.clear()
    dirty = true
    request()
  })
  resize()

  return {
    /** Light up a paper's flake for a moment, and the faces of the people on it. */
    flash(index, amount = 1) {
      for (const flake of [flakes[index], ...(papers[index]?.team || []).map((person) => faces[person])]) {
        if (flake) flake.flash = Math.max(flake.flash, amount)
      }
      request()
    },
    /** Follow one person's papers among the people, or nobody's. */
    choose(person) {
      chosen = person
      request()
    },
    /** Pick up a falling flake at random. */
    catchOne() {
      const free = flakes.filter((flake) => flake.x > 30 && flake.x < width - 30 && flake.y > 30 && flake.y < height - 30 && flake.alpha > 0.15)
      const pick = (free.length ? free : flakes)[Math.floor(Math.random() * (free.length || flakes.length))]
      pick.flash = 1
      setCaught(pick, true)
    },
    release() {
      setCaught(null, false)
    },
    stop() {
      cancelAnimationFrame(frame)
      frame = -1
      observer.disconnect()
      window.removeEventListener('scroll', onScroll)
      root.removeEventListener('pointermove', onMove)
      root.removeEventListener('pointerleave', onLeave)
      root.removeEventListener('click', onClick)
      root.style.cursor = ''
      active?.removeAttribute('data-active')
      active?.removeAttribute('data-settled')
    },
  }
}
