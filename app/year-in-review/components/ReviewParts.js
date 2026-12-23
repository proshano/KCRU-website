import Link from 'next/link'
import { pluralize } from '@/lib/yearInReview'

// Pieces shared by the letter (`/year-in-review`) and the page for each year. `newTab` opens
// a link beside the page, so that a reader of the letter keeps their place in it.

/** One number with its label. `note` may be text or a link. Wrap the tiles in a `<dl>`. */
export function StatTile({ label, value, note }) {
  return (
    <div className="bg-white border border-black/[0.07] rounded-xl shadow-sm p-5 flex flex-col-reverse justify-end">
      <dd className="m-0">
        <span className="block text-4xl font-bold tracking-tight text-[#1a1a1a]">{value}</span>
        {note && <span className="block text-[13px] text-[#888] mt-1">{note}</span>}
      </dd>
      {/* Two lines of room, so a long label does not push its number below the others. */}
      <dt className="text-[13px] font-semibold leading-snug text-[#555] mb-2 min-h-[2.25rem]">{label}</dt>
    </div>
  )
}

/** The years that have a page, as links. `current` marks the page being shown. */
export function YearLinks({ years, current, label = 'Year', newTab = false, className = '' }) {
  if (!years?.length) return null
  return (
    <nav aria-label={label} className={`flex flex-wrap gap-2 ${className}`}>
      {years.map((year) => (
        <Link
          key={year}
          href={`/year-in-review/${year}`}
          prefetch={false}
          target={newTab ? '_blank' : undefined}
          aria-current={year === current ? 'page' : undefined}
          className={
            year === current
              ? 'rounded-full bg-purple px-4 py-1.5 text-sm font-semibold text-white'
              : 'rounded-full border border-black/10 bg-white px-4 py-1.5 text-sm font-semibold text-[#444] transition hover:border-purple hover:text-purple'
          }
        >
          {year}
        </Link>
      ))}
    </nav>
  )
}

/** Investigator names separated by commas, each linked to its profile when it has one. */
export function InvestigatorLinks({ investigators, newTab = false }) {
  return investigators.map((investigator, index) => (
    <span key={investigator.name}>
      {index > 0 && ', '}
      {investigator.slug ? (
        <Link
          href={`/team/${investigator.slug}`}
          prefetch={false}
          target={newTab ? '_blank' : undefined}
          className="font-semibold text-purple hover:underline underline-offset-2"
        >
          {investigator.name}
        </Link>
      ) : (
        <span className="font-semibold">{investigator.name}</span>
      )}
    </span>
  ))
}

/** Pairs of investigators with the number of papers they shared. */
export function PairTable({ pairs, nameOf, className = '' }) {
  return (
    <table className={`w-full text-sm ${className}`}>
      <thead className="sr-only">
        <tr>
          <th scope="col">Investigators</th>
          <th scope="col">Shared papers</th>
        </tr>
      </thead>
      <tbody>
        {pairs.map((pair) => (
          <tr key={`${pair.a}-${pair.b}`} className="border-t border-black/[0.06] first:border-t-0">
            <td className="py-1.5 pr-3 text-[#333]">
              {nameOf.get(pair.a)} and {nameOf.get(pair.b)}
            </td>
            <td className="py-1.5 text-right font-semibold tabular-nums text-[#1a1a1a] whitespace-nowrap">
              {pluralize(pair.count, 'paper')}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
