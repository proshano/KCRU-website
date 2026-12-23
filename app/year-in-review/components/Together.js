'use client'

import { useEffect, useMemo, useState } from 'react'
import { pluralize } from '@/lib/yearInReview'
import { countPairs } from '@/lib/yearInReviewLetter'
import { useStorm } from './stormContext'

// Sine and cosine can differ in the last digit between the server and a browser, which
// React reports as a hydration mismatch, so every coordinate is rounded.
const round = (value) => Math.round(value * 10) / 10

/**
 * Everyone in a circle, with the papers they share floating between them. The storm brings
 * the flakes (`data-formation="people"`); this draws the faces and says who was chosen.
 * `seats` lists the people in the order they sit (`seatPeople`).
 */
export default function Together({ seats, period, children }) {
  const { people, papers, photos, choose } = useStorm()
  const [hovered, setHovered] = useState(null)
  const [pinned, setPinned] = useState(null)
  // A face under the pointer or the keyboard focus wins over one that was clicked.
  const selected = hovered ?? pinned

  // Whom each person shared papers with, the most papers first.
  const partners = useMemo(() => {
    const lists = people.map(() => [])
    for (const [a, b, count] of countPairs({ papers })) {
      lists[a].push({ person: b, count })
      lists[b].push({ person: a, count })
    }
    for (const list of lists) list.sort((x, y) => y.count - x.count || x.person - y.person)
    return lists
  }, [people, papers])

  useEffect(() => {
    choose(selected)
  }, [choose, selected])

  return (
    <div className="grid w-full items-center gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] print:block">
      <div className="lg:self-center">
        {children}
        {/* Beside the circle, room is kept for the sentence, so the text above it stays put. */}
        <p className={`mt-6 border-t pt-5 text-[15px] leading-relaxed text-[#c9bce2] print:hidden lg:min-h-[6.5rem] ${selected === null ? 'border-transparent' : 'border-white/15'}`} aria-live="polite">
          {selected !== null && <Coauthors person={people[selected]} partners={partners[selected]} people={people} period={period} />}
        </p>
      </div>
      <div
        data-formation="people"
        role="group"
        aria-label={`The investigators who published together ${period}. Choose a face to see that person's co-authors.`}
        className="relative order-first mx-auto aspect-square w-full max-w-[min(82svh,46rem)] lg:order-none print:hidden"
        onMouseLeave={() => setHovered(null)}
      >
        {seats.map((person, seat) => {
          const angle = (seat / seats.length) * Math.PI * 2 - Math.PI / 2
          const dimmed = selected !== null && selected !== person && !partners[selected].some((partner) => partner.person === person)
          return (
            <button
              key={person}
              type="button"
              data-face={person}
              aria-pressed={pinned === person}
              aria-label={`${people[person].name}: published with ${pluralize(partners[person].length, 'investigator')}`}
              onMouseEnter={() => setHovered(person)}
              onFocus={() => setHovered(person)}
              onBlur={() => setHovered(null)}
              onClick={() => setPinned((current) => (current === person ? null : person))}
              className="group absolute aspect-square w-[12%] -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full outline-none"
              style={{ left: `${round(50 + 43.5 * Math.cos(angle))}%`, top: `${round(50 + 43.5 * Math.sin(angle))}%` }}
            >
              <span
                className={`block h-full w-full overflow-hidden rounded-full bg-[#cdb8ea] transition duration-200 group-focus-visible:ring-4 group-focus-visible:ring-white ${
                  selected === person ? 'scale-[1.09] ring-4 ring-[#ffd591]' : dimmed ? 'ring-2 ring-white/30 brightness-[0.38] saturate-50' : 'ring-2 ring-white/90'
                }`}
              >
                {photos[person] ? (
                  /* eslint-disable-next-line @next/next/no-img-element -- already cropped and sized by Sanity */
                  <img src={photos[person]} alt="" width={160} height={160} decoding="async" className="h-full w-full object-cover" />
                ) : (
                  <span className="grid h-full place-items-center text-[10px] font-semibold text-[#1f1136]">{people[person].shortName}</span>
                )}
              </span>
              <span className={`pointer-events-none absolute left-1/2 hidden -translate-x-1/2 whitespace-nowrap text-xs font-medium leading-none text-[#c9bce2] sm:block ${Math.sin(angle) < -0.3 ? 'bottom-full mb-2' : 'top-full mt-2'}`}>
                {people[person].shortName}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** One sentence about the chosen person, whose name leads to their news. */
function Coauthors({ person, partners, people, period }) {
  const name = (
    <a href={`#news-${person.slug}`} className="font-semibold text-[#ffd591] underline underline-offset-2">
      {person.name}
    </a>
  )
  if (!partners.length) return <>{name} did not share a publication with another of us {period}.</>
  return (
    <>
      {name} published with {partners.length} of us {period}:{' '}
      {partners
        .map((partner, index) => `${people[partner.person].shortName} (${index ? partner.count : pluralize(partner.count, 'publication')})`)
        .join(', ')}
      .
    </>
  )
}
