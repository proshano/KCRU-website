import { cache } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { avatarUrlFor, sanityFetch, queries } from '@/lib/sanity'
import { getCachedPublicationsDisplay, getPublicationsSinceYear } from '@/lib/publicationsDisplay'
import { isPublicationExcluded } from '@/lib/publicationExclusions'
import { buildOpenGraph, buildTwitterMetadata, normalizeDescription } from '@/lib/seo'
import { buildYearsInReview, listYearInReviewYears, pluralize } from '@/lib/yearInReview'
import { buildLetterOpening, buildStorm, pickExamples, resolveLetter, seatPeople, yearInReviewLetter } from '@/lib/yearInReviewLetter'
import Crystal from './components/Crystal'
import { Cited, Examples, Findings, FlakeSlot, PeopleNews, References, StoryTeam } from './components/LetterParts'
import MusicBox from './components/MusicBox'
import { PairTable, YearLinks } from './components/ReviewParts'
import Storm from './components/Storm'
import Together from './components/Together'
import { display } from './display'
import styles from './letter.module.css'

// The holiday letter from the investigators. Every paper is a snow crystal in one storm, which
// settles into a different shape as each part of the letter comes by. The copy is fixed
// (lib/yearInReviewLetter.js). The papers, the counts and the crystals come from the
// publication list on each render.
export const revalidate = 3600

const FRAME = 'mx-auto w-full max-w-[84rem] px-6 md:px-12'
const PROSE = 'text-pretty text-[17px] leading-[1.75] text-[#d9cfec] print:text-[#333]'
const HEADING = `${display.className} break-after-avoid text-balance text-[clamp(2.5rem,5.4vw,4.75rem)] leading-[1.02] tracking-[-0.01em] text-white print:text-[#1a1a1a]`
const SMALL_HEADING = 'text-sm font-semibold text-[#6b6b6b]'
// A part of the letter that stays on the screen for a while, so the snow has time to land.
const HELD = 'relative print:!h-auto'
const HOLD = 'sticky top-0 flex min-h-[100svh] flex-col justify-center print:static print:min-h-0 print:py-6'

// The stories told before the circle of faces, and between it and the subjects. Any other
// comes after the subjects. The copy lists them in this order, which numbers the references.
const EARLY = ['trials', 'donors']
const MIDDLE = ['genetics']

// Shared by generateMetadata and the page within one render.
const loadLetter = cache(async () => {
  const letter = yearInReviewLetter
  const now = new Date()
  const [settingsRaw, contentRaw, bundle] = await Promise.all([
    sanityFetch(queries.publicSiteSettings),
    sanityFetch(queries.yearInReview),
    getCachedPublicationsDisplay(),
  ])
  const researchers = Array.isArray(contentRaw?.researchers) ? contentRaw.researchers : []
  const source = {
    publications: bundle.publications.filter((publication) => !isPublicationExcluded(publication)),
    provenance: bundle.provenance,
    researchers,
  }
  const review = buildYearsInReview({ fromYear: letter.fromYear, toYear: letter.toYear, ...source })

  return {
    letter,
    review,
    storm: buildStorm(review),
    opening: buildLetterOpening(review),
    copy: resolveLetter(letter, source),
    photoOf: new Map(researchers.map(({ slug, photo }) => [slug?.current || slug, avatarUrlFor(photo, 160)])),
    years: listYearInReviewYears({ sinceYear: getPublicationsSinceYear(), now }),
    unfinished: now.getUTCFullYear() === letter.toYear,
    settings: settingsRaw || {},
  }
})

export async function generateMetadata() {
  const { letter, review, settings } = await loadLetter()
  if (!review.totals.papers) return {}

  const title = letter.name
  const description = normalizeDescription(
    `${letter.title}. The ${pluralize(review.totals.papers, 'paper')} we published from ${letter.fromYear} to ${letter.toYear}, each one drawn as a snowflake.`
  )
  const canonical = '/year-in-review'
  const image = {
    url: letter.shareImage,
    width: 1200,
    height: 630,
    alt: `${letter.title}. A great snow crystal of cut glass, with the portraits of the investigators falling around it.`,
  }
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { ...buildOpenGraph({ settings, title, description, path: canonical }), images: [image] },
    twitter: { ...buildTwitterMetadata({ settings, title, description }), card: 'summary_large_image', images: [image.url] },
  }
}

export default async function HolidayLetterPage() {
  const { letter, review, storm, opening, copy, photoOf, years, unfinished, settings } = await loadLetter()
  const { totals, investigators, pairs } = review
  if (!totals.papers) return notFound()

  const span = `${letter.fromYear} to ${letter.toYear}`
  const indexOf = new Map(storm.papers.map((paper, index) => [paper.id, index]))
  const examples = pickExamples(storm, letter.examples)
  const journals = storm.journals.map((journal, index) => ({ ...journal, index })).filter(({ count }) => count > 0)
  const nameOf = new Map(investigators.map((investigator) => [investigator.id, investigator.name]))
  const unitName = settings?.unitName || 'London Kidney Clinical Research'
  const news = copy.sections.find((section) => section.people.length > 0)
  const stories = copy.sections.filter((section) => section !== news)
  const tell = (wanted) => stories.filter(({ id }) => wanted(id)).map((section) => (
    <Story key={section.id} section={section} indexOf={indexOf} photoOf={photoOf} />
  ))

  return (
    <article data-letter>
      <Storm storm={storm} photos={storm.people.map((person) => photoOf.get(person.slug) || null)} className={styles.letter}>
        {/* The cover */}
        <header data-formation="storm" className={`${styles.cover} relative flex min-h-[calc(100svh-7.35rem)] items-end overflow-hidden pb-12 pt-[31svh] lg:items-center lg:pb-14 lg:pt-6 print:min-h-[9.2in] print:items-end print:break-after-page print:pt-[5in]`}>
          <div className="absolute left-1/2 top-[-17svh] aspect-square w-[min(66svh,140vw)] -translate-x-1/2 max-lg:[mask-image:linear-gradient(#000_58%,transparent_84%)] print:top-[-0.7in] print:w-[7.4in] print:[mask-image:none] lg:left-auto lg:right-[-7vw] lg:top-1/2 lg:w-[min(112svh,66vw)] lg:-translate-y-1/2 lg:translate-x-0">
            <Crystal detail={1024} spin={1.6} className="h-full w-full" />
          </div>
          <div className={`${FRAME} relative`}>
            <div data-hush className="max-w-[36rem]">
              <h1 className={`${display.className} text-[clamp(4.7rem,12.4vw,11.5rem)] leading-[0.84] tracking-[-0.025em] text-white`}>
                {letter.title}
              </h1>
              <p className="mt-6 text-lg font-medium text-white lg:mt-9">{letter.subtitle}</p>
              <p className="mt-3 max-w-md text-pretty leading-relaxed text-[#d9cfec]">
                {letter.greeting}
                <br />
                {letter.intro}
              </p>
              <MusicBox />
            </div>
          </div>
          <p className={`${styles.nudge} absolute bottom-4 left-1/2 hidden -translate-x-1/2 text-[13px] font-medium text-[#b7a9d3] lg:block print:hidden`}>Scroll down</p>
        </header>

        {/* How much */}
        <section className={`${HELD} h-[185svh]`}>
          <div data-formation="number" className={`${HOLD} ${FRAME} items-center`}>
            <div data-number={totals.papers} className="h-[22svh] w-full max-w-[66rem] sm:h-[44svh] print:hidden" aria-hidden="true" />
            <p className={`${styles.landed} mt-[5svh] max-w-[40rem] text-balance text-center text-[clamp(1.15rem,2vw,1.6rem)] leading-snug text-white print:text-[#1a1a1a]`}>{opening[0]}</p>
          </div>
        </section>
        <section className={`${HELD} h-[185svh]`}>
          <div data-formation="number" className={`${HOLD} ${FRAME}`}>
            <ol className="m-0 flex list-none flex-col gap-y-[2svh] p-0 sm:flex-row sm:gap-x-[4vw]">
              {review.years.map(({ year, papers }) => (
                <li key={year} className="min-w-0 basis-0 text-center" style={{ flexGrow: String(papers).length }}>
                  <div data-number={papers} data-year={year} className="mx-auto h-[19svh] w-[70vw] sm:h-[38svh] sm:w-full print:hidden" aria-hidden="true" />
                  <p className={`${styles.landed} mt-[1.6svh] text-lg text-white sm:mt-[4svh] sm:text-xl print:text-[#1a1a1a]`}>
                    <span className="sr-only print:not-sr-only">{pluralize(papers, 'paper')} in </span>
                    {year}{unfinished && year === letter.toYear ? ', so far' : ''}
                  </p>
                </li>
              ))}
            </ol>
            <p className={`${styles.landed} mt-[4svh] text-center text-[#b7a9d3] print:hidden`}>Papers we published each year</p>
          </div>
        </section>

        {/* How to read a snowflake. Those of the papers do not print. */}
        {examples.length > 0 && (
          <section className="flex min-h-[100svh] items-center py-[8svh] print:hidden">
            <div className={FRAME}>
              <div data-hush className="max-w-[62rem]">
                <h2 className={HEADING}>How to read a snowflake</h2>
                <p className={`${PROSE} mt-4 max-w-[42rem]`}>
                  The gold branches stand for us, one pair for each of us on the paper. All six arms are the same, and
                  the shape at the tips shows the subject.
                </p>
              </div>
              <Examples examples={examples} />
            </div>
          </section>
        )}

        {/* Where */}
        {journals.length > 0 && (
          <section className={`${HELD} lg:h-[185svh]`}>
            <div data-formation="journals" className={`${HOLD} ${FRAME} py-[4svh]`}>
              <div data-hush className="max-w-[60rem]">
                <h2 className={HEADING}>Where we published</h2>
                <p className={`${PROSE} mt-4`}>
                  These journals published {journals.reduce((sum, { count }) => sum + count, 0)} of our {pluralize(totals.papers, 'paper')}.
                </p>
              </div>
              {[true, false].map((first) => (
                <ul key={first} className={`m-0 flex list-none flex-wrap justify-center p-0 ${first ? 'mt-[3svh]' : 'mt-[2.5svh] gap-y-[2.5svh]'}`}>
                  {journals.filter(({ lead }) => lead === first).map(({ name, count, index }) => (
                    <li key={name} className={`px-1.5 text-center ${first ? 'w-1/3' : 'w-1/3 sm:w-1/5'}`}>
                      <div data-journal={index} className={`w-full print:hidden ${first ? 'h-[17svh] lg:h-[30svh]' : 'h-[14svh] lg:h-[19svh]'}`} aria-hidden="true" />
                      <p data-hush className={`${styles.landed} mt-2 text-[13px] leading-snug text-[#d9cfec] sm:text-[15px] print:text-[#333]`}>
                        <span className="font-semibold text-white print:text-[#1a1a1a]">{name}</span>
                        <br />
                        {pluralize(count, 'paper')}
                      </p>
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          </section>
        )}

        {tell((id) => EARLY.includes(id))}

        {/* Who with whom */}
        {pairs.length > 0 && (
          <section className="flex min-h-[100svh] items-center py-[12svh] print:min-h-0 print:py-6">
            <div className={FRAME}>
              <Together seats={seatPeople(storm)} period={`from ${span}`}>
                <h2 className={HEADING}>Who wrote with whom</h2>
                <p className={`${PROSE} mt-7`}>{opening[1]}</p>
                <details className="mt-5 print:hidden">
                  <summary className="cursor-pointer text-sm font-semibold text-[#ffd591]">All {pairs.length} pairs as a table</summary>
                  <div className="mt-3 max-h-72 overflow-y-auto rounded-xl bg-white px-4 py-2">
                    <PairTable pairs={pairs} nameOf={nameOf} />
                  </div>
                </details>
              </Together>
            </div>
          </section>
        )}

        {tell((id) => MIDDLE.includes(id))}

        {/* What about */}
        <section className={`${HELD} lg:h-[180svh]`}>
          <div data-formation="subjects" className={`${HOLD} ${FRAME} py-[5svh]`}>
            <div data-hush className="max-w-[60rem]">
              <h2 className={HEADING}>What the papers were about</h2>
              <p className={`${PROSE} mt-5`}>The same {totals.papers} papers by subject. Many fit more than one, and each is shown once.</p>
            </div>
            <ul className="m-0 mt-[2.5svh] flex list-none flex-wrap justify-center gap-y-[2.5svh] p-0">
              {storm.subjects.filter(({ count }) => count > 0).map(({ label, tip, count }) => (
                <li key={label} className="w-1/2 text-center lg:w-1/4">
                  <div data-subject={storm.subjects.findIndex((subject) => subject.tip === tip)} className="h-[21svh] w-full lg:h-[29svh] print:hidden" aria-hidden="true" />
                  <p className={`${styles.landed} mt-2 text-[15px] leading-snug text-[#d9cfec] print:text-[#333]`}>
                    <span className="font-semibold text-white print:text-[#1a1a1a]">{label}</span>
                    <br />
                    {pluralize(count, 'paper')}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {tell((id) => !EARLY.includes(id) && !MIDDLE.includes(id))}

        {/* Everyone */}
        {news && (
          <section aria-labelledby={`letter-${news.id}`} className="py-[14svh] print:py-6">
            <div className={FRAME}>
              <div data-hush className="max-w-[56rem]">
                <h2 id={`letter-${news.id}`} className={HEADING}>{news.heading}</h2>
                {news.paragraphs.map((paragraph, index) => <p key={index} className={`${PROSE} mt-6 max-w-[42rem]`}><Cited pieces={paragraph} /></p>)}
              </div>
              <PeopleNews people={news.people} period={span} />
            </div>
          </section>
        )}

        {/* All together */}
        <section className={`${HELD} h-[220svh]`}>
          <div data-formation="one" className={`${HOLD} items-center print:hidden`}>
            <div className="relative aspect-square w-[min(92vw,86svh)]">
              <Crystal detail={1024} className={`${styles.freeze} absolute inset-0 h-full w-full`} />
            </div>
          </div>
        </section>
        <section className="pb-[26svh] pt-[4svh] print:py-6">
          <div data-hush className="mx-auto max-w-[44rem] space-y-6 px-6 text-center">
            <h2 className={HEADING}>All {totals.papers} papers together</h2>
            <p className={`${PROSE} print:hidden`}>The snowflake above has a pair of branches for each of us.</p>
            {copy.closing.map((paragraph, index) => <p key={index} className={`${PROSE} !text-balance`}><Cited pieces={paragraph} /></p>)}
            <p className={`${display.className} pt-6 text-white print:text-[#1a1a1a]`}>
              <span className="block text-[clamp(2.4rem,5vw,4.2rem)] leading-tight">{letter.signOff}</span>
              <span className="block text-[clamp(1.35rem,2.4vw,2rem)] leading-tight">{unitName}</span>
            </p>
          </div>
        </section>
        <svg viewBox="0 0 1440 110" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px block h-16 w-full sm:h-28 print:hidden" aria-hidden="true">
          <path d="M0 44C190 6 380 14 590 48C800 82 1010 74 1190 40C1290 22 1380 22 1440 32V110H0Z" fill="#e9dff2" fillOpacity="0.6" />
          <path d="M0 74C160 40 350 36 560 66C760 94 930 98 1110 70C1240 50 1350 48 1440 62V110H0Z" fill="#fafaf8" />
        </svg>
      </Storm>

      <footer className="mx-auto w-full max-w-[72rem] px-6 pt-10 md:px-12">
        {copy.references.length > 0 && (
          <section aria-labelledby="letter-references">
            <h2 id="letter-references" className={SMALL_HEADING}>References</h2>
            <References references={copy.references} />
          </section>
        )}
        <section aria-labelledby="letter-method" className="mt-10 border-t border-purple/15 pt-8">
          <h2 id="letter-method" className={SMALL_HEADING}>How this letter was put together</h2>
          <ul className="mt-3 max-w-3xl list-disc space-y-2 pl-5 text-[13px] leading-relaxed text-[#555]">
            <li>
              It covers the {pluralize(review.rosterSize, 'clinical investigator and PhD scientist', 'clinical investigators and PhD scientists')}{' '}
              with a profile on this site today, and the papers each of us published from {span}, wherever we worked at
              the time. Papers come from the{' '}
              <Link href="/publications" prefetch={false} target="_blank" className="text-purple underline underline-offset-2">publication list</Link>.
              Reviews, commentaries, and letters count as papers, and so do trials that list one of us as an investigator.
              The {pluralize(totals.abstracts, 'conference abstract')} from those years {totals.abstracts === 1 ? 'is' : 'are'} not counted.
              {totals.repeated > 0 && ` ${totals.repeated === 1 ? 'One record that repeats' : `${totals.repeated} records that repeat`} a paper, as a translation or a journal cover notice, ${totals.repeated === 1 ? 'is' : 'are'} left out.`}
            </li>
            <li>
              The counts, the snowflakes, and the music are made from the publication list whenever it is refreshed. The
              rest was written in {letter.written} and does not change.
            </li>
            <li>
              A paper is shown under the first subject that fits its topics, in the order{' '}
              {storm.subjects.map(({ label }) => label.toLowerCase()).join('; ')}.
            </li>
            <li>
              Findings are taken from each paper&apos;s abstract. A study was led by its first or last author. An
              investigator in a trial is listed by the journal among the trial&apos;s investigators and is not an author.
            </li>
          </ul>
          {years.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <span className="text-[13px] text-[#555]">Each year in numbers:</span>
              <YearLinks years={years} label="Year pages" newTab />
            </div>
          )}
        </section>
      </footer>
    </article>
  )
}

// How wide each snowflake of a story stands, by how many the story has.
const SLOT_WIDTHS = {
  1: ['w-[72%] max-w-[26rem]'],
  2: ['w-[44%]', 'w-[44%]'],
  3: ['w-[46%]', 'w-[40%]', 'w-[34%]'],
}

/** One story: its text, the faces of the people in it, and the snowflakes of its papers. The
 *  findings of a story with lists name their own people. */
function Story({ section, indexOf, photoOf }) {
  const listed = section.lists.length > 0
  return (
    <section aria-labelledby={`letter-${section.id}`} className="py-[14svh] print:py-6">
      <div className={`${FRAME} ${listed ? '' : 'grid items-center gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]'}`}>
        <div data-hush className={`min-w-0 ${listed ? '' : 'max-w-[40rem]'}`}>
          <h2 id={`letter-${section.id}`} className={HEADING}>{section.heading}</h2>
          {!listed && <StoryTeam team={section.team} photoOf={photoOf} />}
          {section.paragraphs.length > 0 && (
            <div className="mt-6 space-y-5">
              {section.paragraphs.map((paragraph, index) => <p key={index} className={PROSE}><Cited pieces={paragraph} /></p>)}
            </div>
          )}
        </div>
        {!listed && section.papers.length > 0 && (
          <div className="order-first flex flex-wrap items-center justify-center gap-x-6 gap-y-8 lg:order-none print:hidden">
            {section.papers.map((reference, index) => (
              <FlakeSlot
                key={reference.number}
                reference={reference}
                indexOf={indexOf}
                caption
                className={SLOT_WIDTHS[section.papers.length]?.[index] ?? 'w-[40%] max-w-[15rem]'}
              />
            ))}
          </div>
        )}
        {listed && (
          <div className={`mt-10 grid gap-x-16 gap-y-12 ${section.lists.length > 1 ? 'lg:grid-cols-2' : ''}`}>
            {section.lists.map((list, index) => (
              <Findings key={list.heading || index} heading={list.heading} findings={list.findings} indexOf={indexOf} photoOf={photoOf} wide={section.lists.length === 1} />
            ))}
          </div>
        )}
        {section.note && <p className="mt-6 max-w-[52rem] text-pretty text-sm leading-relaxed text-[#b7a9d3] print:text-[#555]">{section.note}</p>}
      </div>
    </section>
  )
}
