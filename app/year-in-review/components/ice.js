import { crystalArm } from '@/lib/snowCrystal'

// Draws the snow crystals of the holiday letter. Large ones are lit by a small WebGL shader:
// each facet leans its own way, so it catches the lamp and bends the night behind it. Small
// ones, and every crystal in a browser without WebGL, are drawn on a plain canvas.

const ARMS = Array.from({ length: 6 }, (_, arm) => [Math.cos((arm * Math.PI) / 3), Math.sin((arm * Math.PI) / 3)])

function tracer(ctx, radius, [cos, sin]) {
  return (points) => {
    ctx.beginPath()
    points.forEach(([x, y], index) => {
      ctx[index ? 'lineTo' : 'moveTo']((x * cos - y * sin) * radius, (x * sin + y * cos) * radius)
    })
  }
}

/** A crystal on a 2D canvas, around the origin, with the light from the upper left. */
export function paintCrystal(ctx, crystal, radius, { fine = true, heart = true, strength = 1 } = {}) {
  const { facets, lines } = crystalArm(crystal, { fine, heart })
  const [lx, ly, lz] = [-0.5, -0.62, 0.6]
  const thin = Math.max(0.5, radius * 0.0032)
  ctx.save()
  ctx.lineJoin = 'round'
  for (const arm of ARMS) {
    const trace = tracer(ctx, radius, arm)
    for (const { points, nx, ny, tilt, kind } of facets) {
      const wx = (nx * arm[0] - ny * arm[1]) * Math.sin(tilt)
      const wy = (nx * arm[1] + ny * arm[0]) * Math.sin(tilt)
      const wz = Math.cos(tilt)
      const diffuse = Math.max(0, wx * lx + wy * ly + wz * lz)
      const shine = Math.max(0, (wx * lx + wy * ly + wz * (lz + 1)) / 1.79) ** 26
      const alpha = kind === 'plate' ? 0.07 : (kind === 'bright' ? 0.4 : 0.1) + diffuse * diffuse * 0.42 + shine * 0.5
      const white = Math.min(1, 0.3 + diffuse * 0.55 + shine)
      trace(points)
      ctx.closePath()
      ctx.fillStyle = `rgba(${Math.round(186 + 69 * white)},${Math.round(204 + 51 * white)},255,${Math.min(1, alpha * strength).toFixed(3)})`
      ctx.fill()
      if (kind === 'plate') continue
      ctx.strokeStyle = `rgba(244,247,255,${Math.min(1, (kind === 'bright' ? 0.85 : 0.36 + shine * 0.5) * strength).toFixed(3)})`
      ctx.lineWidth = thin
      ctx.stroke()
    }
    for (const { points, weight } of lines) {
      trace(points)
      ctx.strokeStyle = `rgba(235,240,255,${Math.min(0.92, 0.5 * weight + 0.1).toFixed(3)})`
      ctx.lineWidth = thin * weight
      ctx.stroke()
    }
  }
  ctx.restore()
}

// The crystal as two pictures for the shader: which way each facet leans and how thick it is
// (red, green and blue), and its cut edges (white on black).
function paintMaps(crystal, size, heart) {
  const { facets, lines } = crystalArm(crystal, { heart })
  const [lean, edge] = [0, 1].map((map) => {
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (map) ctx.fillRect(0, 0, size, size)
    ctx.translate(size / 2, size / 2)
    ctx.lineJoin = 'round'
    return ctx
  })
  const radius = size / 2 - 4
  const thin = Math.max(1, size * 0.00115)
  for (const arm of ARMS) {
    const onLean = tracer(lean, radius, arm)
    const onEdge = tracer(edge, radius, arm)
    for (const { points, nx, ny, tilt, kind } of facets) {
      const k = Math.sin(tilt) * 127
      const thick = kind === 'plate' ? 74 : kind === 'bright' ? 255 : 158
      const color = `rgb(${Math.round(128 + (nx * arm[0] - ny * arm[1]) * k)},${Math.round(128 + (nx * arm[1] + ny * arm[0]) * k)},${thick})`
      onLean(points)
      lean.closePath()
      lean.fillStyle = color
      lean.strokeStyle = color
      lean.lineWidth = 0.8
      lean.fill()
      lean.stroke()
      // A facet hides the edges of what lies under it.
      onEdge(points)
      edge.closePath()
      edge.fillStyle = '#000'
      edge.fill()
      if (kind === 'plate') continue
      edge.strokeStyle = kind === 'bright' ? '#fff' : '#9a9a9a'
      edge.lineWidth = thin
      edge.stroke()
    }
    for (const { points, weight } of lines) {
      onEdge(points)
      edge.strokeStyle = `rgba(255,255,255,${Math.min(1, 0.6 * weight + 0.12)})`
      edge.lineWidth = Math.max(0.9, thin * weight)
      edge.stroke()
      if (weight <= 1) continue
      onLean(points)
      lean.strokeStyle = 'rgb(128,128,255)'
      lean.lineWidth = thin * 1.6 * weight
      lean.stroke()
    }
  }
  return [lean.canvas, edge.canvas]
}

const VERTEX = `attribute vec2 at;
varying vec2 p;
uniform vec2 turn;
void main() {
  p = at;
  gl_Position = vec4(mat2(turn.x, turn.y, -turn.y, turn.x) * at, 0., 1.);
}`

const FRAGMENT = `precision highp float;
varying vec2 p;
uniform sampler2D lean, edge;
uniform vec2 turn, lamp;
uniform float time;
// What the ice bends: the violet night with a warm lamp and a cold one in it.
vec3 night(vec2 q) {
  float warm = exp(-3.2 * dot(q - lamp * .75, q - lamp * .75));
  vec2 c = vec2(-lamp.y, lamp.x) * .7;
  float cold = exp(-2.6 * dot(q - c, q - c));
  float band = .5 + .5 * sin(q.x * 3.1 + q.y * 5.3 + time * .35);
  return vec3(.17, .10, .34) + warm * vec3(1., .74, .42) + cold * vec3(.18, .62, .86) + band * vec3(.07, .08, .22);
}
void main() {
  vec2 uv = vec2(p.x, -p.y) * .5 + .5;
  vec4 facet = texture2D(lean, uv);
  if (facet.a < .02) discard;
  float line = texture2D(edge, uv).r;
  mat2 spin = mat2(turn.x, turn.y, -turn.y, turn.x);
  vec2 tilt = spin * ((facet.rg * 2. - 1.) * vec2(1., -1.));
  vec2 q = spin * p;
  vec3 n = normalize(vec3(tilt * 1.15, .8));
  vec3 l = normalize(vec3(lamp * 1.1 - q * .55, .62));
  float glow = max(dot(n, l), 0.);
  float glint = pow(max(dot(n, normalize(l + vec3(0., 0., 1.))), 0.), 90.);
  vec2 bend = q * .7;
  vec3 through = vec3(night(bend + tilt * .95).r, night(bend + tilt * 1.1).g, night(bend + tilt * 1.25).b);
  float body = facet.b;
  vec3 colour = through * (.35 + body * .75)
    + vec3(.62, .72, 1.) * glow * glow * .34 * body
    + vec3(1., .97, .9) * glint * 1.3 * body
    + vec3(.9, .94, 1.) * line * (.34 + .5 * glow);
  float cover = facet.a * clamp(.3 + body * .55 + glint + line * .4, 0., 1.);
  // No brighter than its own cover: Safari turns anything above that neon green.
  gl_FragColor = vec4(min(colour, 1.) * cover, cover);
}`

function startGlass() {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true })
  if (!gl) return null
  const program = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const at = gl.getAttribLocation(program, 'at')
  gl.enableVertexAttribArray(at)
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0)
  const uniform = Object.fromEntries(['lean', 'edge', 'turn', 'lamp', 'time'].map((name) => [name, gl.getUniformLocation(program, name)]))
  gl.uniform1i(uniform.lean, 0)
  gl.uniform1i(uniform.edge, 1)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
  return { canvas, gl, uniform }
}

// One shader for the page: browsers allow only a few WebGL contexts at a time.
let glass
function getGlass() {
  if (glass === undefined) glass = startGlass()
  return glass && !glass.gl.isContextLost() ? glass : null
}

/**
 * A crystal ready to draw. `draw(ctx, size, options)` paints it `size` device pixels wide
 * around the origin of `ctx`: `turn` in radians, `lamp` the direction of the light (each
 * part from -1 to 1), `time` in seconds. `free()` lets go of its pictures.
 */
export function createIce(crystal, { detail = 512, heart = true } = {}) {
  const drawPlain = (ctx, size, { turn = 0 } = {}) => {
    ctx.save()
    ctx.rotate(turn)
    paintCrystal(ctx, crystal, size / 2, { heart })
    ctx.restore()
  }
  const shared = getGlass()
  if (!shared) return { draw: drawPlain, free() {} }
  const { gl, uniform, canvas } = shared
  const textures = paintMaps(crystal, detail, heart).map((map) => {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, map)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  })
  return {
    draw(ctx, size, { turn = 0, lamp = [-0.6, 0.65], time = 0 } = {}) {
      if (gl.isContextLost()) return drawPlain(ctx, size, { turn })
      const side = Math.max(2, Math.round(size))
      if (canvas.width < side) {
        canvas.width = side
        canvas.height = side
      }
      gl.viewport(0, 0, side, side)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      textures.forEach((texture, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(gl.TEXTURE_2D, texture)
      })
      gl.uniform2f(uniform.turn, Math.cos(-turn), Math.sin(-turn))
      gl.uniform2f(uniform.lamp, lamp[0], lamp[1])
      gl.uniform1f(uniform.time, time)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      ctx.drawImage(canvas, 0, canvas.height - side, side, side, -size / 2, -size / 2, size, size)
      return undefined
    },
    free() {
      for (const texture of textures) gl.deleteTexture(texture)
    },
  }
}
