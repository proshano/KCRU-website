import { cache } from 'react'
import { notFound } from 'next/navigation'
import { avatarUrlFor, sanityFetch, queries } from '@/lib/sanity'
import { getCachedPublicationsDisplay } from '@/lib/publicationsDisplay'
import { isPublicationExcluded } from '@/lib/publicationExclusions'
import { buildOpenGraph, buildTwitterMetadata, normalizeDescription } from '@/lib/seo'
import { buildYearsInReview, pluralize } from '@/lib/yearInReview'
import { buildLetterOpening, buildStorm, resolveLetter, seatPeople, yearInReviewLetter } from '@/lib/yearInReviewLetter'
import Crystal from './components/Crystal'
import { Cited, Findings, FlakeSlot, PairTable, PeopleNews, References, StoryTeam } from './components/LetterParts'
import MusicBox from './components/MusicBox'
import Storm from './components/Storm'
import Together from './components/Together'
import { display } from './display'
import styles from './letter.module.css'

// The holiday letter from the investigators. Every publication is a snow crystal in one storm,
// which settles into a different shape as each part of the letter comes by. The copy is fixed
// (lib/yearInReviewLetter.js). The counts and the crystals come from the publication list on
// each render.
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
// The stories told in words alone, without the snowflakes of their papers.
const PLAIN = ['donors']

// Shared by generateMetadata and the page within one render.
const loadLetter = cache(async () => {
  const letter = yearInReviewLetter
  const [settingsRaw, researchersRaw, bundle] = await Promise.all([
    sanityFetch(queries.publicSiteSettings),
    sanityFetch(queries.researcherCards),
    getCachedPublicationsDisplay(),
  ])
  const researchers = researchersRaw || []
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
    unfinished: new Date().getUTCFullYear() === letter.toYear,
    settings: settingsRaw || {},
  }
})

export async function generateMetadata() {
  const { letter, review, settings } = await loadLetter()
  if (!review.totals.publications) return {}

  const title = letter.name
  const description = normalizeDescription(
    `${letter.title}. Our ${pluralize(review.totals.publications, 'publication')} from ${letter.fromYear} to ${letter.toYear}, each one drawn as a snowflake.`
  )
  const canonical = '/year-in-review'
  const image = {
    url: letter.shareImage,
    width: 1200,
    height: 630,
    alt: `${letter.title}. A great snow crystal of cut glass, with small snowflakes falling around it at night.`,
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
  const { letter, review, storm, opening, copy, photoOf, unfinished, settings } = await loadLetter()
  const { totals, investigators, pairs } = review
  if (!totals.publications) return notFound()

  const span = `${letter.fromYear} to ${letter.toYear}`
  const indexOf = new Map(storm.papers.map((paper, index) => [paper.id, index]))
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
              <p className="mt-6 max-w-[27rem] text-balance text-lg font-medium leading-snug text-white lg:mt-9">{letter.subtitle}</p>
              <MusicBox />
            </div>
          </div>
          <p className={`${styles.nudge} absolute bottom-4 left-1/2 hidden -translate-x-1/2 text-[13px] font-medium text-[#b7a9d3] lg:block print:hidden`}>Scroll down</p>
        </header>

        {/* How much */}
        <section className={`${HELD} h-[185svh]`}>
          <div data-formation="number" className={`${HOLD} ${FRAME} items-center`}>
            <div data-number={totals.publications} className="h-[22svh] w-full max-w-[66rem] sm:h-[44svh] print:hidden" aria-hidden="true" />
            <p className={`${styles.landed} mt-[5svh] max-w-[40rem] text-balance text-center text-[clamp(1.15rem,2vw,1.6rem)] leading-snug text-white print:text-[#1a1a1a]`}>{opening[0]}</p>
          </div>
        </section>
        <section className={`${HELD} h-[185svh]`}>
          <div data-formation="number" className={`${HOLD} ${FRAME}`}>
            <ol className="m-0 flex list-none flex-col gap-y-[2svh] p-0 sm:flex-row sm:gap-x-[4vw]">
              {review.years.map(({ year, count }) => (
                <li key={year} className="min-w-0 basis-0 text-center" style={{ flexGrow: String(count).length }}>
                  <div data-number={count} data-year={year} className="mx-auto h-[19svh] w-[70vw] sm:h-[38svh] sm:w-full print:hidden" aria-hidden="true" />
                  <p className={`${styles.landed} mt-[1.6svh] text-lg text-white sm:mt-[4svh] sm:text-xl print:text-[#1a1a1a]`}>
                    <span className="sr-only print:not-sr-only">{pluralize(count, 'publication')} in </span>
                    {year}{unfinished && year === letter.toYear ? ', so far' : ''}
                  </p>
                </li>
              ))}
            </ol>
            <p className={`${styles.landed} mt-[4svh] text-center text-[#b7a9d3] print:hidden`}>Our publications each year</p>
          </div>
        </section>

        {/* Where */}
        {journals.length > 0 && (
          <section className={`${HELD} lg:h-[185svh]`}>
            <div data-formation="journals" className={`${HOLD} ${FRAME} py-[4svh]`}>
              <div data-hush className="max-w-[60rem]">
                <h2 className={HEADING}>Where we published</h2>
                <p className={`${PROSE} mt-4`}>
                  Of our {pluralize(totals.publications, 'publication')}, {journals.reduce((sum, { count }) => sum + count, 0)} were in these journals.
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
                        {pluralize(count, 'publication')}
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
            <div data-hush className="max-w-[60rem] xl:max-w-none">
              <h2 className={HEADING}>What the publications were about</h2>
            </div>
            <ul className="m-0 mt-[2.5svh] flex list-none flex-wrap justify-center gap-y-[2.5svh] p-0">
              {storm.subjects.filter(({ count }) => count > 0).map(({ label, tip, count }) => (
                <li key={label} className="w-1/2 text-center lg:w-1/4">
                  <div data-subject={storm.subjects.findIndex((subject) => subject.tip === tip)} className="h-[21svh] w-full lg:h-[29svh] print:hidden" aria-hidden="true" />
                  <p className={`${styles.landed} mt-2 text-[15px] leading-snug text-[#d9cfec] print:text-[#333]`}>
                    <span className="font-semibold text-white print:text-[#1a1a1a]">{label}</span>
                    <br />
                    {pluralize(count, 'publication')}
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
              <PeopleNews people={news.people} />
            </div>
          </section>
        )}

        {/* All together */}
        <section className="relative h-[220svh] print:hidden" aria-hidden="true">
          <div className={HOLD}>
            <div data-formation="one" className="mx-auto h-[94svh] w-[94vw]" />
          </div>
        </section>
        <section className="pb-[26svh] pt-[4svh] print:py-6">
          <div data-hush className="mx-auto max-w-[44rem] space-y-6 px-6 text-center">
            <h2 className={HEADING}>{letter.thanks}</h2>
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

/** One story: its text, the faces of the people in it, and the snowflakes of its papers, or
 *  its text beside its heading. The findings of a story with lists name their own people. */
function Story({ section, indexOf, photoOf }) {
  const listed = section.lists.length > 0
  const plain = PLAIN.includes(section.id)
  const paragraphs = section.paragraphs.map((paragraph, index) => <p key={index} className={PROSE}><Cited pieces={paragraph} /></p>)
  return (
    <section aria-labelledby={`letter-${section.id}`} className="py-[14svh] print:py-6">
      <div className={`${FRAME} ${listed ? '' : `grid gap-x-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] ${plain ? 'gap-y-6' : 'items-center gap-y-10'}`}`}>
        <div data-hush className={`min-w-0 ${listed ? '' : 'max-w-[40rem]'}`}>
          <h2 id={`letter-${section.id}`} className={HEADING}>{section.heading}</h2>
          {!listed && <StoryTeam team={section.team} photoOf={photoOf} />}
          {!plain && paragraphs.length > 0 && <div className="mt-6 space-y-5">{paragraphs}</div>}
        </div>
        {plain && <div data-hush className="max-w-[40rem] space-y-5 lg:pt-3">{paragraphs}</div>}
        {!listed && !plain && section.papers.length > 0 && (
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
