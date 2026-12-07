'use client'

import Script from 'next/script'
import { useEffect } from 'react'
import { usePathname } from 'next/navigation'

export function initAltmetricBadges() {
  if (typeof window !== 'undefined' && typeof window._altmetric_embed_init === 'function') {
    window._altmetric_embed_init()
  }
}

/**
 * Altmetric embed script loader with automatic reinitialization when newly mounted
 * publication sections or route changes introduce badge placeholders.
 */
export default function AltmetricScript({ triggerKey = 0 }) {
  const pathname = usePathname()

  useEffect(() => {
    if (typeof window === 'undefined') return undefined

    let timerId = null
    const frameId = window.requestAnimationFrame(() => {
      timerId = window.setTimeout(() => {
        initAltmetricBadges()
      }, 50)
    })

    return () => {
      window.cancelAnimationFrame(frameId)
      if (timerId !== null) window.clearTimeout(timerId)
    }
  }, [pathname, triggerKey])

  return (
    <Script
      src="https://d1bxh8uas1mnw7.cloudfront.net/assets/embed.js"
      strategy="lazyOnload"
      onLoad={initAltmetricBadges}
    />
  )
}
