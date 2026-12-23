'use client'

import { useEffect, useRef } from 'react'
import { PORTRAIT } from '@/lib/snowCrystal'
import styles from '../letter.module.css'
import Crystal from './Crystal'
import { useStorm } from './stormContext'

/** An investigator's portrait at the heart of their own crystal. */
export default function PersonCrystal({ slug }) {
  const { people, photos } = useStorm()
  const place = people.findIndex((person) => person.slug === slug)
  const plate = useRef(null)

  useEffect(() => {
    const element = plate.current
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

  return (
    <div ref={plate} className={`${styles.plate} relative mx-auto aspect-square w-full max-w-[22rem] rounded-full`}>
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
  )
}
