'use client'

import { useEffect, useRef } from 'react'
import { createIce } from './ice'
import { useStorm } from './stormContext'

const MOST_PIXELS = 1280

// The lamp that lights every large crystal follows the pointer. Without one it wanders.
const pointer = { x: 0, y: 0, at: -Infinity }
let watching = 0
const follow = (event) => {
  if (event.pointerType !== 'mouse') return
  pointer.x = event.clientX
  pointer.y = event.clientY
  pointer.at = performance.now()
}

function watchPointer() {
  if (!watching) window.addEventListener('pointermove', follow, { passive: true })
  watching += 1
  return () => {
    watching -= 1
    if (!watching) window.removeEventListener('pointermove', follow)
  }
}

/**
 * One crystal in glass: of a `paper` or a `person` by index, or of the whole group. An arm
 * points at `turn` degrees (straight up unless set), and `spin` is in degrees a second.
 * `heart={false}` leaves room for a portrait.
 */
export default function Crystal({ paper, person, heart = true, detail = 512, turn = -90, spin = 0, className = '' }) {
  const { crystals } = useStorm()
  const canvasRef = useRef(null)
  const crystal = paper !== undefined ? crystals.papers[paper] : person !== undefined ? crystals.people[person] : crystals.group

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas.getContext('2d')
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const lamp = [-0.6, 0.65]
    const begun = performance.now()
    let ice = null
    let frame = 0
    let visible = false
    let drawn = false

    const draw = (now) => {
      if (!canvas.width) return
      const seconds = (now - begun) / 1000
      const rect = canvas.getBoundingClientRect()
      const angle = 2.3 + seconds * 0.22 + rect.top * 0.0016
      let wanted = still ? lamp : [Math.cos(angle) * 0.85, Math.sin(angle) * 0.85]
      if (!still && now - pointer.at < 5000) {
        const reach = Math.max(rect.width, 320) * 0.6
        const x = (pointer.x - rect.left - rect.width / 2) / reach
        const y = (rect.top + rect.height / 2 - pointer.y) / reach
        const far = Math.max(1, Math.hypot(x, y))
        wanted = [x / far, y / far]
      }
      lamp[0] += (wanted[0] - lamp[0]) * 0.06
      lamp[1] += (wanted[1] - lamp[1]) * 0.06
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.translate(canvas.width / 2, canvas.height / 2)
      ice ??= createIce(crystal, { detail, heart })
      ice.draw(ctx, canvas.width, { turn: ((turn + (still ? 0 : seconds) * spin) * Math.PI) / 180, lamp, time: seconds })
      drawn = true
    }
    const loop = (now) => {
      draw(now)
      frame = visible && !still ? requestAnimationFrame(loop) : 0
    }
    const start = () => {
      if (!frame && visible) frame = requestAnimationFrame(loop)
    }

    const sizes = new ResizeObserver(([entry]) => {
      const side = Math.min(MOST_PIXELS, Math.round(entry.contentRect.width * Math.min(2, window.devicePixelRatio || 1)))
      if (!side || side === canvas.width) return
      canvas.width = side
      canvas.height = side
      if (visible) draw(performance.now())
    })
    const views = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) {
        start()
      } else {
        ice?.free()
        ice = null
      }
    }, { rootMargin: '15% 0px' })
    // Paper shows whatever was last drawn, so draw what the reader has not scrolled to.
    const onPrint = () => {
      if (!drawn) draw(performance.now())
    }
    const unwatch = watchPointer()
    sizes.observe(canvas)
    views.observe(canvas)
    window.addEventListener('beforeprint', onPrint)
    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
      views.disconnect()
      window.removeEventListener('beforeprint', onPrint)
      unwatch()
      ice?.free()
    }
  }, [crystal, detail, heart, turn, spin])

  return <canvas ref={canvasRef} className={`block aspect-square ${className}`} aria-hidden="true" />
}
