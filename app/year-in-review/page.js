import { cache } from 'react'
import { notFound } from 'next/navigation'
import { avatarUrlFor, sanityFetch, queries } from '@/lib/sanity'
import { getCachedPublicationsDisplay } from '@/lib/publicationsDisplay'
import { isPublicationExcluded } from '@/lib/publicationExclusions'
import { buildOpenGraph, buildTwitterMetadata, getSiteBaseUrl, normalizeDescription } from '@/lib/seo'
import { getShareButtons, shareIcons } from '@/lib/sharing'
import { buildYearsInReview, pluralize } from '@/lib/yearInReview'
import { buildLetterOpening, buildStorm, resolveLetter, seatPeople, yearInReviewLetter } from '@/lib/yearInReviewLetter'
import Crystal from './components/Crystal'
import { Findings, FlakeSlot, Linked, PeopleNews, StoryTeam } from './components/LetterParts'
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

const PATH = '/year-in-review'

const FRAME = 'mx-auto w-full max-w-[84rem] px-6 md:px-12'
const PROSE = 'text-pretty text-[17px] leading-[1.75] text-[#d9cfec] print:text-[#333]'
const HEADING = `${display.className} break-after-avoid text-balance text-[clamp(2.5rem,5.4vw,4.75rem)] leading-[1.02] tracking-[-0.01em] text-white print:text-[#1a1a1a]`
// A part of the letter that stays on the screen for a while, so the snow has time to land.
const HELD = 'relative print:!h-auto'
const HOLD = 'sticky top-0 flex min-h-[100svh] flex-col justify-center print:static print:min-h-0 print:py-6'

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
    settings: settingsRaw || {},
  }
})

export async function generateMetadata() {
  const { letter, review, settings } = await loadLetter()
  if (!review.totals.publications) return {}

  const title = letter.name
  const description = normalizeDescription(
    `${letter.title}: ${letter.subtitle.toLowerCase()}. Our ${pluralize(review.totals.publications, 'publication')} from ${letter.fromYear} to ${letter.toYear}, each one drawn as a snowflake.`
  )
  const canonical = PATH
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
  const { letter, review, storm, opening, copy, photoOf, settings } = await loadLetter()
  const { totals } = review
  if (!totals.publications) return notFound()

  const span = `${letter.fromYear} to ${letter.toYear}`
  const indexOf = new Map(storm.papers.map((paper, index) => [paper.id, index]))
  const journals = storm.journals.map((journal, index) => ({ ...journal, index })).filter(({ count }) => count > 0)
  const unitName = settings?.unitName || 'London Kidney Clinical Research'
  const news = copy.sections.find((section) => section.people.length > 0)
  const stories = copy.sections.filter((section) => section !== news)
  // LinkedIn takes only the address and shows the picture and description from the metadata.
  const share = getShareButtons({
    title: letter.title,
    laySummary: `${letter.title}: ${letter.subtitle.toLowerCase()}. ${letter.presenter}.`,
    url: `${getSiteBaseUrl()}${PATH}`,
  })

  return (
    <article data-letter>
      <Storm storm={storm} photos={storm.people.map((person) => photoOf.get(person.slug) || null)} className={styles.letter}>
        {/* The cover */}
        <header data-formation="storm" className={`${styles.cover} relative flex min-h-[calc(100svh-4.85rem)] items-start overflow-hidden pb-24 pt-[var(--sky)] lg:items-center lg:pb-10 lg:pt-4 print:min-h-[9.2in] print:items-end print:break-after-page print:pt-[5in]`}>
          <div className={styles.glass}>
            <div>
              <Crystal detail={1024} spin={1.6} className="h-full w-full" />
            </div>
          </div>
          <div className={`${FRAME} relative`}>
            <div data-hush className="max-w-[36rem]">
              <h1 className={`${display.className} whitespace-nowrap text-[16.2vw] leading-none tracking-[-0.025em] text-white lg:max-w-[4em] lg:whitespace-normal lg:text-[min(12.4vw,calc(26svh-4rem),11.5rem)] lg:leading-[0.84]`}>
                {letter.title}
              </h1>
              <p className={`${display.className} mt-1 max-w-[9.5em] text-balance text-[11.2vw] italic leading-[1.02] text-[#ffd591] sm:text-[9vw] lg:mt-[3svh] lg:text-[min(4.9vw,calc(9svh-1rem),4.9rem)]`}>{letter.subtitle}</p>
              <p className="mt-5 max-w-[27rem] text-balance text-base font-medium leading-snug text-white sm:text-lg lg:mt-[3svh]">{letter.presenter}</p>
              <MusicBox />
            </div>
          </div>
        </header>

        {/* How much */}
        <section data-linger className={`${HELD} h-[185svh]`}>
          <div data-formation="number" className={`${HOLD} ${FRAME} items-center`}>
            <div data-number={totals.publications} className="h-[22svh] w-full max-w-[66rem] sm:h-[44svh] print:hidden" aria-hidden="true" />
            <p className={`${styles.landed} mt-[5svh] max-w-[40rem] text-balance text-center text-[clamp(1.15rem,2vw,1.6rem)] leading-snug text-white print:text-[#1a1a1a]`}>{opening[0]}</p>
          </div>
        </section>
        <section data-linger className={`${HELD} h-[185svh]`}>
          <div data-formation="number" className={`${HOLD} ${FRAME}`}>
            <ol className="m-0 flex list-none flex-col gap-y-[2svh] p-0 sm:flex-row sm:gap-x-[4vw]">
              {review.years.map(({ year, count }) => (
                <li key={year} className="min-w-0 basis-0 text-center" style={{ flexGrow: String(count).length }}>
                  <div data-number={count} data-year={year} className="mx-auto h-[19svh] w-[70vw] sm:h-[38svh] sm:w-full print:hidden" aria-hidden="true" />
                  <p className={`${styles.landed} mt-[1.6svh] text-lg text-white sm:mt-[4svh] sm:text-xl print:text-[#1a1a1a]`}>
                    <span className="sr-only print:not-sr-only">{pluralize(count, 'publication')} in </span>
                    {year}
                  </p>
                </li>
              ))}
            </ol>
            <p className={`${styles.landed} mt-[4svh] text-center text-[#b7a9d3] print:hidden`}>Our publications each year</p>
          </div>
        </section>

        {/* Where */}
        {journals.length > 0 && (
          <section data-linger className={`${HELD} lg:h-[185svh]`}>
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

        {/* What about */}
        <section data-linger className={`${HELD} lg:h-[185svh]`}>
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

        {/* Who with whom */}
        {opening[1] && (
          <section data-linger className={`${HELD} lg:h-[150svh]`}>
            <div className={`${HOLD} ${FRAME} py-[12svh]`}>
              <Together seats={seatPeople(storm)} period={`from ${span}`}>
                <h2 className={HEADING}>We worked together, a lot.</h2>
                <p className={`${PROSE} mt-7`}>{opening[1]}</p>
              </Together>
            </div>
          </section>
        )}

        {stories.map((section) => <Story key={section.id} section={section} indexOf={indexOf} photoOf={photoOf} />)}

        {/* Everyone */}
        {news && (
          <section aria-labelledby={`letter-${news.id}`} className="py-[14svh] print:py-6">
            <div className={FRAME}>
              <div data-hush className="max-w-[56rem]">
                <h2 id={`letter-${news.id}`} className={HEADING}>{news.heading}</h2>
                {news.paragraphs.map((paragraph, index) => <p key={index} className={`${PROSE} mt-6 max-w-[42rem]`}><Linked pieces={paragraph} /></p>)}
              </div>
              <PeopleNews people={news.people} />
            </div>
          </section>
        )}

        {/* All together */}
        <section className="relative h-[220svh] print:hidden" aria-hidden="true">
          {/* Room above for the small player, and below for the arrow. */}
          <div className={`${HOLD} touch-pan-y touch-pinch-zoom pb-16 pt-20`}>
            <div data-hush className={`${FRAME} pb-[2svh] text-center text-white`}>
              <p className={`${display.className} text-[clamp(1.9rem,3.6vw,3.2rem)] leading-tight`}>Touch the snowflakes</p>
              <p className="mt-1 text-pretty text-[17px] leading-snug sm:text-lg">Each one plays the notes of the people on that publication.</p>
            </div>
            <div data-formation="one" className="relative mx-auto w-[94vw] flex-1">
              <div data-strum className={styles.strum} />
              {/* Any press on the page turns the sound on (Storm.js), so this only has to ask for one. */}
              <button type="button" tabIndex={-1} className={`${styles.ask} absolute left-1/2 top-1/2 inline-flex min-h-12 w-max -translate-x-1/2 -translate-y-1/2 cursor-pointer items-center gap-3 whitespace-nowrap rounded-full bg-white px-6 text-[17px] font-semibold text-[#1b1038] shadow-2xl hover:bg-[#ffe3b3]`}>
                <svg viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M2 6v4h2.5L8 13V3L4.5 6zM10.5 5.7a3.3 3.3 0 0 1 0 4.6M12.6 3.6a6.2 6.2 0 0 1 0 8.8" /></svg>
                Turn on the sound
              </button>
            </div>
          </div>
        </section>
        <section className="pb-[26svh] pt-[4svh] print:py-6">
          <div data-hush className="mx-auto max-w-[44rem] space-y-6 px-6 text-center">
            <h2 className={HEADING}>{letter.thanks}</h2>
            {copy.closing.map((paragraph, index) => <p key={index} className={`${PROSE} !text-balance !text-white print:!text-[#333]`}><Linked pieces={paragraph} /></p>)}
            <p className={`${display.className} pt-6 text-white print:text-[#1a1a1a]`}>
              <span className="block text-[clamp(2.4rem,5vw,4.2rem)] leading-tight">{letter.signOff}</span>
              <span className="block text-[clamp(1.35rem,2.4vw,2rem)] leading-tight">{unitName}</span>
            </p>
            <ul className="m-0 flex list-none flex-wrap justify-center gap-3 p-0 pt-4 print:hidden">
              {share.map(({ platform, label, url, ariaLabel }) => (
                <li key={platform}>
                  <a href={url} target="_blank" rel="noopener noreferrer" aria-label={ariaLabel} className="inline-flex min-h-12 items-center gap-3 rounded-full border border-white/30 bg-[#1a0f36]/70 px-6 text-[17px] font-semibold text-white transition hover:border-white hover:bg-white hover:text-[#1b1038] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                    <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: shareIcons[platform] }} />
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <svg viewBox="0 0 1440 110" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px block h-16 w-full sm:h-28 print:hidden" aria-hidden="true">
          <path d="M0 44C190 6 380 14 590 48C800 82 1010 74 1190 40C1290 22 1380 22 1440 32V110H0Z" fill="#e9dff2" fillOpacity="0.6" />
          <path d="M0 74C160 40 350 36 560 66C760 94 930 98 1110 70C1240 50 1350 48 1440 62V110H0Z" fill="#fafaf8" />
        </svg>
      </Storm>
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
  const paragraphs = section.paragraphs.map((paragraph, index) => <p key={index} className={PROSE}><Linked pieces={paragraph} /></p>)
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
            {section.papers.map((paper, index) => (
              <FlakeSlot
                key={paper.id}
                paper={paper}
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
              <Findings key={list.heading || index} heading={list.heading} findings={list.findings} indexOf={indexOf} photoOf={photoOf} />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
