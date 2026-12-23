'use client'

import { useEffect, useMemo } from 'react'
import { countPairs } from '@/lib/yearInReviewLetter'
import { CoauthorSentence, round, useCoauthors } from './coauthors'
import { useStorm } from './stormContext'

/**
 * Everyone in a circle, with the papers they share floating between them. The storm brings
 * the flakes (`data-formation="people"`); this draws the faces and says who was chosen.
 * `seats` lists the people in the order they sit (`seatPeople`).
 */
export default function Together({ seats, period, children }) {
  const { people, papers, photos, choose } = useStorm()
  const links = useMemo(() => countPairs({ papers }), [papers])
  const { partners, pinned, selected, setHovered, toggle, isPartner } = useCoauthors(people, links)

  useEffect(() => {
    choose(selected)
  }, [choose, selected])

  return (
    <div className="grid w-full items-center gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] print:block">
      <div className="lg:self-center">
        {children}
        <p className="mt-6 min-h-[8.5rem] border-t border-white/15 pt-5 text-[15px] leading-relaxed text-[#c9bce2] print:hidden sm:min-h-[6.5rem]" aria-live="polite">
          {selected === null ? (
            'Each snowflake sits between the people who wrote the paper. Choose a face to see that person\u2019s papers.'
          ) : (
            <CoauthorSentence
              nodes={people}
              partners={partners}
              selected={selected}
              period={period}
              others="us"
              renderName={(node) => (
                <a href={`#news-${node.slug}`} className="font-semibold text-[#ffd591] underline underline-offset-2">
                  {node.name}
                </a>
              )}
            />
          )}
        </p>
      </div>
      <div
        data-formation="people"
        role="group"
        aria-label={`The investigators who shared papers ${period}. Choose a face to see that person's co-authors.`}
        className="relative order-first mx-auto aspect-square w-full max-w-[min(82svh,46rem)] lg:order-none print:hidden"
        onMouseLeave={() => setHovered(null)}
      >
        {seats.map((person, seat) => {
          const angle = (seat / seats.length) * Math.PI * 2 - Math.PI / 2
          const dimmed = selected !== null && selected !== person && !isPartner(person)
          const count = partners[person].length
          return (
            <button
              key={person}
              type="button"
              data-face={person}
              aria-pressed={pinned === person}
              aria-label={`${people[person].name}: shared papers with ${count} ${count === 1 ? 'investigator' : 'investigators'}`}
              onMouseEnter={() => setHovered(person)}
              onFocus={() => setHovered(person)}
              onBlur={() => setHovered(null)}
              onClick={() => toggle(person)}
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
