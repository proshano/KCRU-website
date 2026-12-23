'use client'

import { useEffect, useRef, useState } from 'react'
import { PORTRAIT } from '@/lib/snowCrystal'
import styles from '../letter.module.css'
import Crystal from './Crystal'
import { createIce } from './ice'
import { useStorm } from './stormContext'

// Sanity allows portraits on a canvas for some addresses of the site only. The image
// optimizer serves them from the site itself.
const sameOrigin = (url) => `/_next/image?url=${encodeURIComponent(url)}&w=256&q=75`

function loadImage(source) {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = source
  })
}

/** The snowflake as a picture to keep: 1500 by 1875, the shape of a card. */
async function drawKeepsake({ crystal, person, photo, period, fonts }) {
  const width = 1500
  const height = 1875
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  const night = ctx.createLinearGradient(0, 0, 0, height)
  night.addColorStop(0, '#0d0720')
  night.addColorStop(1, '#2a1658')
  ctx.fillStyle = night
  ctx.fillRect(0, 0, width, height)
  const glow = ctx.createRadialGradient(750, 760, 0, 750, 760, 900)
  glow.addColorStop(0, 'rgba(118, 78, 206, 0.55)')
  glow.addColorStop(1, 'rgba(118, 78, 206, 0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, width, height)

  const [face] = await Promise.all([
    photo ? loadImage(sameOrigin(photo)) : null,
    document.fonts.load(`400 100px ${fonts.display}`),
  ])
  const radius = 640
  ctx.save()
  ctx.translate(750, 760)
  const ice = createIce(crystal, { detail: 2048, heart: !face })
  ice.draw(ctx, radius * 2, { turn: -Math.PI / 2, lamp: [-0.62, 0.62], time: 1 })
  ice.free()
  if (face) {
    const inner = radius * PORTRAIT
    ctx.beginPath()
    ctx.arc(0, 0, inner, 0, Math.PI * 2)
    ctx.save()
    ctx.clip()
    ctx.drawImage(face, -inner, -inner, inner * 2, inner * 2)
    ctx.restore()
    ctx.lineWidth = 7
    ctx.strokeStyle = '#fff'
    ctx.stroke()
  }
  ctx.restore()

  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  ctx.font = `400 104px ${fonts.display}`
  ctx.fillText(person.name, 750, 1600, 1380)
  ctx.fillStyle = '#c9bce2'
  ctx.font = `400 38px ${fonts.text}`
  ctx.fillText('A branch for each London Kidney co-author', 750, 1680, 1380)
  ctx.fillText(period, 750, 1738, 1380)
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

/** An investigator's portrait at the heart of their own crystal, which can be saved. */
export default function PersonCrystal({ slug, period, fontClass }) {
  const { people, photos, crystals } = useStorm()
  const place = people.findIndex((person) => person.slug === slug)
  const figure = useRef(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    const element = figure.current
    if (!element) return undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      element.setAttribute('data-grown', '')
      observer.disconnect()
    }, { threshold: 0.45 })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  if (place < 0) return null
  const person = people[place]

  async function save(event) {
    setSaving(true)
    try {
      const fonts = {
        display: getComputedStyle(event.currentTarget.querySelector('[data-font]')).fontFamily,
        text: getComputedStyle(document.body).fontFamily,
      }
      const blob = await drawKeepsake({
        crystal: crystals.people[place],
        person,
        photo: photos[place],
        period,
        fonts,
      })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = `snowflake-${slug}.png`
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 10000)
    } finally {
      setSaving(false)
    }
  }

  return (
    <figure ref={figure} className="m-0">
      <div className={`${styles.plate} relative mx-auto aspect-square w-full max-w-[22rem] rounded-full`}>
        <div className={`${styles.grow} h-full w-full`}>
          <Crystal person={place} heart={false} detail={512} className="h-full w-full" />
        </div>
        <span
          className="absolute left-1/2 top-1/2 block aspect-square -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-full bg-[#cdb8ea] ring-2 ring-white/90"
          style={{ width: `${PORTRAIT * 100}%` }}
        >
          {photos[place] && (
            /* eslint-disable-next-line @next/next/no-img-element -- already cropped and sized by Sanity */
            <img src={photos[place]} alt="" width={160} height={160} loading="lazy" decoding="async" className="h-full w-full object-cover" />
          )}
        </span>
      </div>
      <figcaption className="mt-1 text-center print:hidden">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          aria-label={`Save ${person.name}'s snowflake as a picture`}
          className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-full px-4 text-[13px] font-semibold text-[#c9bce2] transition hover:bg-white/10 hover:text-white disabled:opacity-60"
        >
          <span data-font className={`${fontClass} sr-only`} aria-hidden="true" />
          <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 2v8M4.5 7 8 10.5 11.5 7M2.5 13.5h11" />
          </svg>
          {saving ? 'Saving' : 'Save this snowflake'}
        </button>
      </figcaption>
    </figure>
  )
}
