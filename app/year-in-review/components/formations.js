import { seededRandom, starReach } from '../../../lib/snowCrystal.js'

// The shapes the storm settles into. Each function returns points in CSS pixels from the top
// left of a box, with the radius that suits a snowflake there.

/** `count` points spread evenly inside a number, so 77 flakes can spell 77. */
export function fillNumber(text, count, width, height, font) {
  const scale = Math.min(1, 460 / Math.max(width, height, 1))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(width * scale))
  canvas.height = Math.max(1, Math.ceil(height * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.font = `700 200px ${font}`
  const gap = 10
  const advances = [...text].map((digit) => ctx.measureText(digit).width + gap)
  const measured = ctx.measureText(text)
  const tall = measured.actualBoundingBoxAscent + measured.actualBoundingBoxDescent
  const wide = advances.reduce((sum, advance) => sum + advance, -gap)
  const fit = Math.min(canvas.width / wide, canvas.height / tall) * 0.97
  ctx.setTransform(fit, 0, 0, fit, (canvas.width - wide * fit) / 2, (canvas.height - tall * fit) / 2 + measured.actualBoundingBoxAscent * fit)
  let along = 0
  for (const [index, digit] of [...text].entries()) {
    ctx.fillText(digit, along, 0)
    along += advances[index]
  }

  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const xs = []
  const ys = []
  let area = 0
  for (let index = 3; index < data.length; index += 4) if (data[index] > 127) area += 1
  const step = Math.max(1, Math.round(Math.sqrt(area / 5200)))
  for (let y = 0; y < canvas.height; y += step) {
    for (let x = 0; x < canvas.width; x += step) {
      if (data[(y * canvas.width + x) * 4 + 3] <= 127) continue
      xs.push(x)
      ys.push(y)
    }
  }
  if (!xs.length || !count) return { points: [], radius: 0 }

  // Lloyd's method: every point moves to the middle of the ink nearest to it, again and
  // again. A grid keeps each search among the points close by.
  const random = seededRandom(text)
  const px = new Float32Array(count)
  const py = new Float32Array(count)
  for (let point = 0; point < count; point += 1) {
    const pick = Math.min(xs.length - 1, Math.floor(((point + random()) / count) * xs.length))
    px[point] = xs[pick]
    py[point] = ys[pick]
  }
  const cell = Math.sqrt(area / count) * 1.7
  const columns = Math.ceil(canvas.width / cell) + 1
  for (let round = 0; round < 18; round += 1) {
    const grid = new Map()
    for (let point = 0; point < count; point += 1) {
      const key = Math.floor(py[point] / cell) * columns + Math.floor(px[point] / cell)
      if (grid.has(key)) grid.get(key).push(point)
      else grid.set(key, [point])
    }
    const sumX = new Float64Array(count)
    const sumY = new Float64Array(count)
    const sums = new Uint32Array(count)
    for (let index = 0; index < xs.length; index += 1) {
      const column = Math.floor(xs[index] / cell)
      const row = Math.floor(ys[index] / cell)
      let best = -1
      let nearest = Infinity
      for (let y = row - 1; y <= row + 1; y += 1) {
        for (let x = Math.max(0, column - 1); x <= Math.min(columns - 1, column + 1); x += 1) {
          for (const point of grid.get(y * columns + x) || []) {
            const distance = (px[point] - xs[index]) ** 2 + (py[point] - ys[index]) ** 2
            if (distance >= nearest) continue
            nearest = distance
            best = point
          }
        }
      }
      if (best < 0) continue
      sumX[best] += xs[index]
      sumY[best] += ys[index]
      sums[best] += 1
    }
    for (let point = 0; point < count; point += 1) {
      if (!sums[point]) continue
      px[point] = sumX[point] / sums[point]
      py[point] = sumY[point] / sums[point]
    }
  }
  return {
    points: Array.from({ length: count }, (_, point) => [px[point] / scale, py[point] / scale]),
    radius: Math.sqrt(area / count / Math.PI) / scale,
  }
}

const GOLDEN = Math.PI * (3 - Math.sqrt(5))

/** `count` points packed in a disc around the middle of a box, `spacing` apart. The first has
 *  the middle to itself. */
export function packDisc(count, width, height, spacing) {
  return Array.from({ length: count }, (_, index) => {
    const away = index ? spacing * Math.sqrt(index + 3) * 0.62 : 0
    return [width / 2 + away * Math.cos(index * GOLDEN), height / 2 + away * Math.sin(index * GOLDEN)]
  })
}

/** `count` equal circles on a triangular lattice, as ice packs: three make a triangle, six a
 *  larger one, thirteen a star. The fewer there are, the larger they stand. */
export function packEqual(count, width, height) {
  if (!count) return { points: [], radius: 0 }
  // The middle can be on a circle, inside a triangle of three or between two. The best is the
  // one with the smallest cluster, and a finished outermost ring counts in its favour.
  let best = null
  for (const [cx, cy] of [[0, 0], [1, -1 / Math.sqrt(3)], [1, 0]]) {
    const places = []
    for (let row = -7; row <= 7; row += 1) {
      for (let column = -8; column <= 8; column += 1) {
        const x = column * 2 + (row % 2 ? 1 : 0) - cx
        const y = row * Math.sqrt(3) - cy
        places.push({ x, y, away: Math.round(Math.hypot(x, y) * 1000) })
      }
    }
    places.sort((a, b) => a.away - b.away || Math.abs(a.x) - Math.abs(b.x) || b.y - a.y)
    const used = places.slice(0, count)
    const size = used.at(-1).away + (places[count]?.away === used.at(-1).away ? 400 : 0)
    if (!best || size < best.size) best = { used, size }
  }
  const xs = best.used.map(({ x }) => x)
  const ys = best.used.map(({ y }) => y)
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const radius = Math.min(width / (right - left + 2), height / (bottom - top + 2))
  return {
    points: best.used.map(({ x, y }) => [width / 2 + (x - (left + right) / 2) * radius, height / 2 + (y - (top + bottom) / 2) * radius]),
    radius,
  }
}

/** Papers between their authors: each starts in the middle of its people and is nudged until
 *  it covers neither a neighbour nor a face, inside a circle of radius `reach`. `faces` are
 *  `[x, y]`, and `teams` hold their indexes. */
export function settleBetween(teams, faces, { radiusOf, faceRadius, center, reach }) {
  const random = seededRandom('between')
  const homes = teams.map((team) => {
    const x = team.reduce((sum, person) => sum + faces[person][0], 0) / team.length
    const y = team.reduce((sum, person) => sum + faces[person][1], 0) / team.length
    return [x, y]
  })
  const points = homes.map(([x, y]) => [x + (random() - 0.5) * 8, y + (random() - 0.5) * 8])
  const radii = teams.map(radiusOf)
  for (let round = 0; round < 160; round += 1) {
    const pull = 0.06 * (1 - round / 160)
    points.forEach((point, index) => {
      point[0] += (homes[index][0] - point[0]) * pull
      point[1] += (homes[index][1] - point[1]) * pull
      for (let other = index + 1; other < points.length; other += 1) {
        const dx = points[other][0] - point[0]
        const dy = points[other][1] - point[1]
        const apart = Math.hypot(dx, dy) || 0.01
        const wanted = (radii[index] + radii[other]) * 0.94
        if (apart >= wanted) continue
        const push = (wanted - apart) / 2 / apart
        point[0] -= dx * push
        point[1] -= dy * push
        points[other][0] += dx * push
        points[other][1] += dy * push
      }
      for (const [fx, fy] of faces) {
        const dx = point[0] - fx
        const dy = point[1] - fy
        const apart = Math.hypot(dx, dy) || 0.01
        const wanted = faceRadius + radii[index] * 0.9
        if (apart >= wanted) continue
        point[0] += (dx / apart) * (wanted - apart)
        point[1] += (dy / apart) * (wanted - apart)
      }
      const out = Math.hypot(point[0] - center[0], point[1] - center[1])
      if (out > reach) {
        point[0] = center[0] + ((point[0] - center[0]) * reach) / out
        point[1] = center[1] + ((point[1] - center[1]) * reach) / out
      }
    })
  }
  return points.map((point, index) => ({ point, radius: radii[index] }))
}

const BRANCHES = [0.34, 0.45, 0.56, 0.67, 0.78]

/** One great snowflake made of `count` small ones, with an arm pointing up, on the lines of
 *  `groupCrystal`. Six equal arms take what six can share, and the rest gather at the heart. */
export function buildGreatFlake(count, width, height) {
  const each = Math.floor(count / 6)
  const arm = (gap) => {
    const points = []
    for (let x = 0.955; x > 0.16; x -= gap) points.push([x, 0])
    for (const at of BRANCHES) {
      for (let along = gap; along <= starReach(at) + gap * 0.25; along += gap) {
        points.push([at + along * 0.5, along * 0.866], [at + along * 0.5, along * -0.866])
      }
    }
    return points
  }
  let gap = 1.2
  while (gap > 0.01 && arm(gap - 0.001).length <= each) gap -= 0.001
  const points = []
  const one = each ? arm(gap) : []
  for (let turn = 0; turn < 6; turn += 1) {
    const angle = (turn * Math.PI) / 3 - Math.PI / 2
    for (const [x, y] of one) points.push([x * Math.cos(angle) - y * Math.sin(angle), x * Math.sin(angle) + y * Math.cos(angle)])
  }
  const left = count - points.length
  for (let index = 0; index < left; index += 1) {
    const ring = index === 0 && left % 6 === 1 ? 0 : 1 + Math.floor(index / 6)
    const angle = ((index % 6) * Math.PI) / 3 + (ring % 2 ? 0 : Math.PI / 6)
    points.push([ring * gap * 0.8 * Math.cos(angle), ring * gap * 0.8 * Math.sin(angle)])
  }
  const size = Math.min(width, height) / 2
  return {
    points: points.map(([x, y]) => [width / 2 + x * size * 0.99, height / 2 + y * size * 0.99]),
    radius: gap * size * 0.6,
  }
}
