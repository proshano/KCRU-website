import { cache } from 'react'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { sanityFetch, queries } from '@/lib/sanity'
import { getCachedPublicationsDisplay, getPublicationsSinceYear } from '@/lib/publicationsDisplay'
import { isPublicationExcluded } from '@/lib/publicationExclusions'
import { buildOpenGraph, buildTwitterMetadata, normalizeDescription } from '@/lib/seo'
import {
  buildNetworkView,
  buildYearInReview,
  buildYearInReviewSummary,
  listYearInReviewYears,
  parseYearInReviewParam,
  pluralize,
} from '@/lib/yearInReview'
import { yearInReviewLetter } from '@/lib/yearInReviewLetter'
import CollaborationNetwork from '../components/CollaborationNetwork'
import { InvestigatorLinks, PairTable, StatTile, YearLinks } from '../components/ReviewParts'

// Counted from the publication list on each render, so a refresh of that list (which also
// revalidates this route, see lib/publicationRevalidation.js) updates every year.
export const revalidate = 3600

const TOP_PAIR_LIMIT = 8

export function generateStaticParams() {
  return listYearInReviewYears({ sinceYear: getPublicationsSinceYear() }).map((year) => ({ year: String(year) }))
}

// Shared by generateMetadata and the page within one render.
const loadYearInReview = cache(async (yearParam) => {
  const sinceYear = getPublicationsSinceYear()
  const now = new Date()
  const years = listYearInReviewYears({ sinceYear, now })
  const year = parseYearInReviewParam(yearParam, { sinceYear, now })
  if (!year) return null

  const [settingsRaw, contentRaw, bundle] = await Promise.all([
    sanityFetch(queries.publicSiteSettings),
    sanityFetch(queries.yearInReview),
    getCachedPublicationsDisplay(),
  ])
  const review = buildYearInReview({
    year,
    publications: bundle.publications.filter((publication) => !isPublicationExcluded(publication)),
    provenance: bundle.provenance,
    researchers: Array.isArray(contentRaw?.researchers) ? contentRaw.researchers : [],
    sinceYear,
  })
  const inProgress = year === now.getUTCFullYear()
  const stories = Array.isArray(contentRaw?.stories) ? contentRaw.stories : []
  const story = String(stories.find((entry) => Number(entry?.year) === year)?.story || '').trim()

  return {
    year,
    years,
    review,
    inProgress,
    story,
    summary: buildYearInReviewSummary(review, { inProgress }),
    settings: settingsRaw || {},
  }
})

export async function generateMetadata({ params }) {
  const { year: yearParam } = await params
  const data = await loadYearInReview(yearParam)
  if (!data) return {}

  const title = `${data.year} in review`
  const description = normalizeDescription(data.summary || `Research publications in ${data.year}.`)
  const canonical = `/year-in-review/${data.year}`
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: buildOpenGraph({ settings: data.settings, title, description, path: canonical }),
    twitter: buildTwitterMetadata({ settings: data.settings, title, description }),
  }
}

export default async function YearInReviewPage({ params }) {
  const { year: yearParam } = await params
  const data = await loadYearInReview(yearParam)
  if (!data) return notFound()

  const { year, years, review, inProgress, story, summary } = data
  const { totals, previous, investigators, pairs, topics } = review
  const nameOf = new Map(investigators.map((investigator) => [investigator.id, investigator.name]))
  const { nodes, links, groups: visibleGroups } = buildNetworkView(review)
  const inLetter = year >= yearInReviewLetter.fromYear && year <= yearInReviewLetter.toYear
  const siteGroups = visibleGroups.filter((group) => group.kind === 'site').length
  const hasScientists = visibleGroups.some((group) => group.kind === 'scientist')
  const topPairs = pairs.slice(0, TOP_PAIR_LIMIT)
  const storyParagraphs = story.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean)

  return (
    <main className="max-w-[1400px] mx-auto px-6 md:px-12 py-12 space-y-14">
      <header>
        <p className="text-sm font-semibold text-[#888] uppercase tracking-[0.08em]">Year in review</p>
        <h1 className="text-4xl font-bold tracking-tight mt-2">{inProgress ? `${year} so far` : `${year} in review`}</h1>
        <YearLinks years={years} current={year} className="mt-5" />
        {inLetter && (
          <Link href="/year-in-review" prefetch={false} className="arrow-link text-[13px] mt-4 w-fit">
            The news behind these numbers: {yearInReviewLetter.name}
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M5 12h14M12 5l7 7-7 7" />
            </svg>
          </Link>
        )}
        {totals.papers === 0 ? (
          <p className="text-[17px] leading-relaxed text-[#444] mt-6 max-w-3xl">
            No papers are listed for {year} yet.
          </p>
        ) : (
          <p className="text-[17px] leading-relaxed text-[#444] mt-6 max-w-3xl">{summary}</p>
        )}
        {!inProgress && totals.papers > 0 && (
          <p className="text-sm text-[#888] mt-3 max-w-3xl">
            These counts follow the investigators on this site today back to {year}, wherever they worked at the time.
          </p>
        )}
        {storyParagraphs.map((paragraph, index) => (
          <p key={index} className="text-[17px] leading-relaxed text-[#444] mt-4 max-w-3xl">
            {paragraph}
          </p>
        ))}
      </header>

      {totals.papers > 0 && (
        <>
          <section aria-label={`${year} in numbers`}>
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatTile label="Papers" value={totals.papers} note={previous && `${previous.papers} in ${previous.year}`} />
              <StatTile label="Journals" value={totals.journals} note={previous && `${previous.journals} in ${previous.year}`} />
              <StatTile
                label="Papers shared by two or more investigators"
                value={totals.sharedPapers}
                note={previous && `${previous.sharedPapers} in ${previous.year}`}
              />
              <StatTile label="Conference abstracts" value={totals.abstracts} note="Counted apart from papers" />
            </dl>
          </section>

          <section aria-labelledby="yir-together">
            <h2 id="yir-together" className="text-2xl font-bold tracking-tight">Who published together</h2>
            {pairs.length === 0 ? (
              <p className="text-[#555] mt-3 max-w-3xl">
                No paper in {year} listed two or more of these investigators.
              </p>
            ) : (
              <>
                <p className="text-[#555] mt-3 max-w-3xl">
                  Each line joins two investigators who were listed on the same paper in {year}.{' '}
                  {pairs.length} of the {review.possiblePairs} possible pairs shared at least one paper
                  {totals.threeOrMore > 0 && <>, and {pluralize(totals.threeOrMore, 'paper')} listed three or more investigators</>}.
                </p>
                <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] items-start">
                  <div className="bg-white border border-black/[0.07] rounded-xl shadow-sm p-5 sm:p-6">
                    <CollaborationNetwork period={`in ${year}`} nodes={nodes} links={links} groups={visibleGroups} />
                  </div>
                  <div className="space-y-6">
                    {(siteGroups > 1 || hasScientists) && (
                      <ul className="space-y-2 text-[15px] text-[#444] list-none p-0 m-0">
                        {siteGroups > 1 && (
                          <li>
                            <strong className="font-semibold text-[#1a1a1a]">{pluralize(totals.crossSitePapers, 'paper')}</strong>{' '}
                            listed investigators from more than one hospital site.
                          </li>
                        )}
                        {hasScientists && (
                          <li>
                            <strong className="font-semibold text-[#1a1a1a]">{pluralize(totals.clinicianScientistPapers, 'paper')}</strong>{' '}
                            listed a clinical investigator together with a PhD scientist.
                          </li>
                        )}
                        <li>
                          <strong className="font-semibold text-[#1a1a1a]">
                            {review.investigatorsWithPartner} of {pluralize(investigators.length, 'investigator')}
                          </strong>{' '}
                          shared a paper with at least one of the others.
                        </li>
                      </ul>
                    )}
                    <div>
                      <h3 className="text-sm font-semibold text-[#888] uppercase tracking-[0.08em]">Most shared papers</h3>
                      <PairTable pairs={topPairs} nameOf={nameOf} className="mt-3" />
                      {pairs.length > topPairs.length && (
                        <details className="mt-4">
                          <summary className="cursor-pointer text-sm font-semibold text-purple">
                            All {pairs.length} pairs as a table
                          </summary>
                          <PairTable pairs={pairs} nameOf={nameOf} className="mt-3" />
                        </details>
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </section>

          <section aria-labelledby="yir-topics">
            <h2 id="yir-topics" className="text-2xl font-bold tracking-tight">What the papers were about</h2>
            <p className="text-[#555] mt-3 max-w-3xl">
              The {topics.length} most common topics among the {pluralize(totals.papers, 'paper')}. A paper can carry
              more than one topic.
              {/* The bars are hidden on a narrow screen, where the table shows both years as numbers. */}
              {previous && <span className="hidden sm:inline"> The ring on each bar marks the count in {previous.year}.</span>}
            </p>
            <div className="mt-6 bg-white border border-black/[0.07] rounded-xl shadow-sm p-5 sm:p-6">
              <TopicTable topics={topics} year={year} previousYear={previous?.year} />
            </div>
            <div className="mt-6 grid gap-6 md:grid-cols-2">
              <CountList title="Study designs" entries={review.designs} />
              <CountList title="Methods" entries={review.methods} />
            </div>
          </section>

          {review.featured.length > 0 && (
            <section aria-labelledby="yir-featured">
              <h2 id="yir-featured" className="text-2xl font-bold tracking-tight">
                Papers with three or more of these investigators
              </h2>
              {review.featuredTotal > review.featured.length && (
                <p className="text-[#555] mt-3 max-w-3xl">
                  Showing {review.featured.length} of {review.featuredTotal}, those with the most investigators first.
                </p>
              )}
              <div className="mt-6 grid gap-4 md:grid-cols-2">
                {review.featured.map((paper) => (
                  <FeaturedPaper key={paper.href || paper.title} paper={paper} />
                ))}
              </div>
            </section>
          )}

          <section aria-labelledby="yir-method" className="max-w-3xl">
            <h2 id="yir-method" className="text-sm font-semibold text-[#888] uppercase tracking-[0.08em]">
              How these numbers are counted
            </h2>
            <ul className="mt-3 space-y-2 text-sm leading-relaxed text-[#555] list-disc pl-5">
              <li>
                The counts cover the {pluralize(review.rosterSize, 'clinical investigator and PhD scientist', 'clinical investigators and PhD scientists')}{' '}
                with a profile on this site today, and the papers each of them published in {year}, wherever they
                worked at the time.
              </li>
              <li>
                An investigator is linked to a paper as an author or as a named investigator of the study. Papers come
                from the <Link href="/publications" prefetch={false} className="text-purple underline underline-offset-2">publication list</Link>.
              </li>
              <li>
                Conference abstracts are counted on their own. They are not part of the lines between investigators or
                the topic counts.
              </li>
              {totals.repeated > 0 && (
                <li>
                  {totals.repeated === 1 ? 'One record' : `${totals.repeated} records`} in the publication list for {year}{' '}
                  {totals.repeated === 1 ? 'repeats' : 'repeat'} a paper already counted, as a translation or a journal
                  cover notice, and {totals.repeated === 1 ? 'is' : 'are'} left out.
                </li>
              )}
              {visibleGroups.some((group) => group.kind === 'site') && (
                <li>Colours show each clinical investigator&apos;s primary study site.</li>
              )}
              <li>
                Topics, study designs, and methods are tagged automatically, so a small difference between two years
                may reflect the tagging rather than the research.
              </li>
              <li>
                The page is recounted whenever the publication list is refreshed, so the numbers can change as papers
                are added or corrected.
              </li>
            </ul>
          </section>
        </>
      )}
    </main>
  )
}

function TopicTable({ topics, year, previousYear }) {
  const scale = Math.max(1, ...topics.map((topic) => Math.max(topic.count, topic.previousCount || 0)))
  const percent = (count) => `${(count / scale) * 100}%`
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-xs font-semibold text-[#888]">
          <th scope="col" className="pb-2 text-left font-semibold">Topic</th>
          <th className="hidden sm:table-cell pb-2 w-[42%]" aria-hidden="true" />
          <th scope="col" className="pb-2 pl-3 text-right font-semibold">{year}</th>
          {previousYear && <th scope="col" className="pb-2 pl-3 text-right font-semibold">{previousYear}</th>}
          <th scope="col" className="pb-2 pl-3 text-right font-semibold">Investigators</th>
        </tr>
      </thead>
      <tbody>
        {topics.map((topic) => (
          <tr key={topic.name} className="border-t border-black/[0.06]">
            <th scope="row" className="py-2 pr-3 text-left font-medium text-[#1a1a1a]">{topic.name}</th>
            <td className="hidden sm:table-cell py-2" aria-hidden="true">
              <div className="relative h-3">
                <div className="absolute inset-y-0 left-0 rounded-r bg-purple" style={{ width: percent(topic.count) }} />
                {previousYear && (
                  <div
                    className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#1a1a1a] bg-white"
                    style={{ left: percent(topic.previousCount || 0) }}
                    title={`${topic.previousCount || 0} in ${previousYear}`}
                  />
                )}
              </div>
            </td>
            <td className="py-2 pl-3 text-right font-semibold tabular-nums text-[#1a1a1a]">{topic.count}</td>
            {previousYear && <td className="py-2 pl-3 text-right tabular-nums text-[#666]">{topic.previousCount || 0}</td>}
            <td className="py-2 pl-3 text-right tabular-nums text-[#666]">{topic.investigators}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function CountList({ title, entries }) {
  if (!entries.length) return null
  const scale = Math.max(1, ...entries.map((entry) => entry.count))
  return (
    <div className="bg-white border border-black/[0.07] rounded-xl shadow-sm p-5 sm:p-6">
      <h3 className="text-sm font-semibold text-[#888] uppercase tracking-[0.08em]">{title}</h3>
      <table className="mt-3 w-full text-sm">
        <thead className="sr-only">
          <tr>
            <th scope="col">{title}</th>
            <th scope="col">Papers</th>
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => (
            <tr key={entry.name}>
              <th scope="row" className="py-1.5 pr-3 text-left font-medium text-[#1a1a1a] w-1/2">{entry.name}</th>
              <td className="py-1.5" aria-hidden="true">
                <div className="h-2.5 rounded-r bg-purple" style={{ width: `${(entry.count / scale) * 100}%` }} />
              </td>
              <td className="py-1.5 pl-3 text-right font-semibold tabular-nums text-[#1a1a1a] w-10">{entry.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function FeaturedPaper({ paper }) {
  return (
    <article className="bg-white border border-black/[0.07] rounded-xl shadow-sm p-5 sm:p-6">
      <p className="text-xs font-semibold text-purple">
        {pluralize(paper.investigators.length, 'investigator')}
        {paper.journal && <span className="text-[#888]"> · {paper.journal}</span>}
      </p>
      <h3 className="mt-1.5 text-[17px] font-semibold leading-snug text-[#1a1a1a]">
        {paper.href ? (
          <a href={paper.href} target="_blank" rel="noopener noreferrer" className="hover:text-purple hover:underline underline-offset-2">
            {paper.title}
          </a>
        ) : (
          paper.title
        )}
      </h3>
      {paper.laySummary && <p className="mt-2 text-sm leading-relaxed text-[#555]">{paper.laySummary}</p>}
      <p className="mt-3 text-sm text-[#444]">
        <InvestigatorLinks investigators={paper.investigators} />
      </p>
    </article>
  )
}
