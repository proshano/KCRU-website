import Link from 'next/link'
import { countOfUs } from '@/lib/yearInReviewLetter'
import { display } from '../display'
import Crystal from './Crystal'
import PersonCrystal from './PersonCrystal'
import { InvestigatorLinks } from './ReviewParts'

// Pieces of the holiday letter at `/year-in-review`. `pieces` are what `resolveLetter` makes
// of a text: `{ text }` and `{ references }` in turn. An element with `data-flake` is where
// the storm puts the snowflake of that paper (see stormEngine.js).

/** A text with its citations as small numbers. Each number opens its paper. */
export function Cited({ pieces }) {
  return pieces.map((piece, index) => (
    piece.references ? <Citations key={index} references={piece.references} /> : piece.text
  ))
}

function Citations({ references }) {
  return (
    <sup className="ml-px whitespace-nowrap text-[0.65em] font-semibold leading-none">
      {references.map((reference, index) => (
        <span key={reference.number}>
          {index > 0 && ', '}
          {reference.href ? (
            <a
              href={reference.href}
              target="_blank"
              rel="noopener noreferrer"
              title={reference.title}
              aria-label={`Reference ${reference.number}: ${reference.title}`}
              className="text-[#ffd591] hover:underline print:text-purple"
            >
              {reference.number}
            </a>
          ) : (
            reference.number
          )}
        </span>
      ))}
    </sup>
  )
}

// American rules put a comma before the "and", as the rest of the site does.
const NAMES = new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' })

function Faces({ team, photoOf, size }) {
  return (
    <span className="flex shrink-0 pl-1.5 print:hidden" aria-hidden="true">
      {team.map((person) => (
        <span key={person.slug} className={`-ml-1.5 block shrink-0 overflow-hidden rounded-full bg-[#cdb8ea] ring-2 ring-[#1b1038] ${size}`}>
          {photoOf.get(person.slug) && (
            /* eslint-disable-next-line @next/next/no-img-element -- already cropped and sized by Sanity */
            <img src={photoOf.get(person.slug)} alt="" width={160} height={160} loading="lazy" decoding="async" className="h-full w-full object-cover" />
          )}
        </span>
      ))}
    </span>
  )
}

/** The faces and names of the investigators whose studies a story is about. */
export function StoryTeam({ team, photoOf }) {
  if (!team.length) return null
  return (
    <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2">
      <Faces team={team} photoOf={photoOf} size="h-9 w-9 sm:h-11 sm:w-11" />
      <span className="min-w-[16rem] flex-1 text-sm leading-snug text-[#b7a9d3] print:text-[#555]">
        Studies by {NAMES.format(team.map((person) => person.name))}
      </span>
    </div>
  )
}

/** Room for the snowflake of one paper, which links to the paper. */
export function FlakeSlot({ reference, indexOf, className = '', caption = false }) {
  const index = indexOf.get(reference.id)
  if (index === undefined) return null
  return (
    <a
      href={reference.href || undefined}
      target="_blank"
      rel="noopener noreferrer"
      title={reference.title}
      aria-label={`${reference.title}. ${reference.journal}, ${reference.year}`}
      className={`block rounded-full text-center outline-none focus-visible:ring-2 focus-visible:ring-white print:hidden ${className}`}
    >
      <span data-flake={index} className="block aspect-square w-full" />
      {caption && (
        <span className="mt-2 block text-[13px] leading-snug text-[#b7a9d3]">
          <span className="font-semibold text-white">{[reference.journalName, reference.year].filter(Boolean).join(', ')}</span>
          <br />
          {countOfUs(reference.investigators.length)}
        </span>
      )}
    </a>
  )
}

/** Findings as a list: the snowflake of the paper, what was studied, where it was published,
 *  what the paper found, and who of us was on it. `wide` sets them in two columns where there
 *  is room. */
export function Findings({ heading, findings, indexOf, photoOf, wide = false }) {
  return (
    <div>
      {heading && <h3 className={`${display.className} mb-4 text-[2rem] leading-tight text-white print:text-xl print:text-[#1a1a1a]`}>{heading}</h3>}
      <dl className={wide ? 'gap-x-16 lg:grid lg:grid-cols-2' : ''}>
        {findings.map(({ topic, text, papers, team, credit }) => (
          <div key={topic} className="flex items-center gap-5 border-t border-white/15 py-6 break-inside-avoid sm:gap-7 print:border-black/15">
            <div className="flex w-[84px] shrink-0 flex-col items-center gap-2 print:hidden sm:w-[104px]">
              {papers.map((reference) => (
                <FlakeSlot key={reference.number} reference={reference} indexOf={indexOf} className={papers.length > 1 ? 'w-[66px] sm:w-[78px]' : 'w-full'} />
              ))}
            </div>
            <div data-hush className="min-w-0">
              <dt className="text-[17px] font-semibold leading-snug text-white print:text-[#1a1a1a]">{topic}</dt>
              <dd className="m-0 mt-1 text-sm leading-snug text-[#ffd591] print:text-[#555]">
                {papers.map((reference) => [reference.journalName, reference.year].filter(Boolean).join(', ')).join('; ')}
              </dd>
              <dd className="m-0 mt-2 text-pretty leading-relaxed text-[#d9cfec] print:text-[#444]"><Cited pieces={text} /></dd>
              {credit && (
                <dd className="m-0 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm leading-snug text-[#b7a9d3] print:mt-1 print:text-[#555]">
                  <Faces team={team} photoOf={photoOf} size="h-8 w-8" />
                  <span className="min-w-[10.5rem] flex-1">{credit}</span>
                </dd>
              )}
            </div>
          </div>
        ))}
      </dl>
    </div>
  )
}

/** Snowflakes side by side, from one of us to many. On the top arm the branches that stand
 *  for us are gold. */
export function Examples({ examples }) {
  return (
    <ul className="mt-8 grid list-none gap-x-10 gap-y-10 p-0 md:grid-cols-3 lg:gap-x-16">
      {examples.map(({ index, us, branches, title, journal, year, href, tip }) => (
        <li key={index} className="grid grid-cols-[42%_1fr] items-center gap-x-5 md:block">
          <div className="relative mx-auto w-full max-w-[min(24rem,46svh)]">
            <Crystal paper={index} detail={1024} className="w-full" />
            <svg viewBox="-1.008 -1.008 2.016 2.016" className="absolute inset-0 h-full w-full" aria-hidden="true">
              {branches.map(({ at, length }) => (
                <path
                  key={at}
                  d={`M${(-0.866 * length).toFixed(3)} ${(-at - length / 2).toFixed(3)}L0 ${(-at).toFixed(3)}L${(0.866 * length).toFixed(3)} ${(-at - length / 2).toFixed(3)}`}
                  fill="none"
                  stroke="#ffc861"
                  strokeWidth="0.017"
                  strokeLinecap="round"
                />
              ))}
            </svg>
          </div>
          <div data-hush className="md:mt-4 md:text-center">
            <h3 className={`${display.className} text-[1.9rem] leading-tight text-white md:text-[2.4rem]`}>{us}</h3>
            <p className="mt-2 text-pretty text-[15px] leading-snug text-[#d9cfec]">
              <a href={href || undefined} target="_blank" rel="noopener noreferrer" className="hover:underline underline-offset-2">{title}</a>
            </p>
            <p className="mt-1.5 text-[13px] text-[#b7a9d3]">
              <span className="font-semibold text-[#ffd591]">{[journal, year].filter(Boolean).join(', ')}</span>
              <br />
              {tip}
            </p>
          </div>
        </li>
      ))}
    </ul>
  )
}

/** Everyone in turn: a portrait at the heart of a crystal, and a few sentences. */
export function PeopleNews({ people, period }) {
  return (
    <ul className="mt-14 grid list-none gap-x-12 gap-y-20 p-0 md:grid-cols-2 xl:grid-cols-3 print:mt-6 print:grid-cols-3 print:gap-x-6 print:gap-y-7">
      {people.map((person) => (
        <li key={person.slug} id={`news-${person.slug}`} className="scroll-mt-10 break-inside-avoid">
          <PersonCrystal slug={person.slug} period={period} fontClass={display.className} />
          <h3 className={`${display.className} mt-3 text-center text-[1.9rem] leading-tight text-white print:mt-1 print:text-lg print:text-[#1a1a1a]`}>
            <Link href={`/team/${person.slug}`} prefetch={false} target="_blank" className="hover:underline underline-offset-4 decoration-1">{person.name}</Link>
          </h3>
          <p data-hush className="mx-auto mt-3 max-w-[27rem] text-pretty text-[15.5px] leading-[1.7] text-[#cfc4e4] print:mt-1 print:text-[10.5px] print:leading-normal print:text-[#444]">
            <Cited pieces={person.text} />
          </p>
        </li>
      ))}
    </ul>
  )
}

/** Every cited paper, numbered as in the letter. */
export function References({ references }) {
  return (
    <ol className="mt-4 list-none gap-x-12 p-0 text-[13px] leading-snug text-[#555] md:columns-2 print:columns-2 print:gap-x-6 print:text-[11px]">
      {references.map((reference) => (
        <li key={reference.number} className="mb-3 flex gap-2.5 break-inside-avoid">
          <span className="w-5 shrink-0 text-right font-semibold tabular-nums text-purple">{reference.number}</span>
          <span>
            {reference.href ? (
              <a href={reference.href} target="_blank" rel="noopener noreferrer" className="font-medium text-[#1a1a1a] hover:text-purple hover:underline underline-offset-2">
                {reference.title}
              </a>
            ) : (
              <span className="font-medium text-[#1a1a1a]">{reference.title}</span>
            )}
            . {[reference.journal, reference.year].filter(Boolean).join(', ')}.
            {reference.investigators.length > 0 && (
              <>
                {' '}
                <InvestigatorLinks investigators={reference.investigators} newTab />
              </>
            )}
          </span>
        </li>
      ))}
    </ol>
  )
}
