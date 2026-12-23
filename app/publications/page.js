import { avatarUrlFor, sanityFetch, queries } from '@/lib/sanity'
import { getCachedPublicationsDisplay, getPublicationsSinceYear } from '@/lib/publicationsDisplay'
import { isPublicationExcluded } from '@/lib/publicationExclusions'
import { pickProvenanceForPublications, buildPublicationBrowserRecords } from '@/lib/publicationUtils'
import Link from 'next/link'
import { yearInReviewLetter } from '@/lib/yearInReviewLetter'
import PublicationsBrowser from './PublicationsBrowser'
import { buildOpenGraph, buildTwitterMetadata, normalizeDescription, resolveSiteTitle } from '@/lib/seo'

// Scheduled and manual PubMed updates also invalidate this page and its year data.
export const revalidate = 3600 // 1 hour

export async function generateMetadata() {
  const [settingsRaw, pageContentRaw] = await Promise.all([
    sanityFetch(queries.publicSiteSettings),
    sanityFetch(queries.pageContent)
  ])

  const settings = settingsRaw || {}
  const content = pageContentRaw || {}
  const siteTitle = resolveSiteTitle(settings)
  const rawTitle = (content.publicationsTitle || '').trim()
  const title = rawTitle && !rawTitle.includes('{') ? rawTitle : 'Publications'
  const description = normalizeDescription(
    content.publicationsDescription || `Research publications from ${siteTitle}.`
  )
  const canonical = '/publications'

  return {
    title,
    description,
    alternates: {
      canonical,
      types: {
        'application/rss+xml': [{ url: '/publications/feed.xml', title: `${siteTitle} publications` }]
      }
    },
    openGraph: buildOpenGraph({
      settings,
      title,
      description,
      path: canonical
    }),
    twitter: buildTwitterMetadata({
      settings,
      title,
      description
    })
  }
}

export default async function PublicationsPage() {
  const [settingsRaw, researchersRaw, pageContentRaw, bundle] = await Promise.all([
    sanityFetch(queries.publicSiteSettings),
    sanityFetch(queries.researcherCards),
    sanityFetch(queries.pageContent),
    getCachedPublicationsDisplay(),
  ])
  const settings = settingsRaw || {}
  const altmetricEnabled = settings?.altmetric?.enabled === true
  const researchers = Array.isArray(researchersRaw) ? researchersRaw : []
  const content = pageContentRaw || {}
  const researcherChips = researchers.map((r) => ({
    _id: r._id,
    name: r.name,
    slug: typeof r.slug === 'string' ? r.slug : r.slug?.current || '',
    photoUrl: avatarUrlFor(r.photo, 64),
  }))

  const { provenance, meta } = bundle
  const publications = bundle.publications.filter(pub => !isPublicationExcluded(pub))
  const sinceYear = getPublicationsSinceYear()

  const formatGeneratedAt = (ts) => {
    if (!ts) return null
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/New_York',
        year: 'numeric',
        month: 'short',
        day: '2-digit',
      }).format(new Date(ts))
    } catch (err) {
      console.error('Failed to format generatedAt', err)
      return null
    }
  }

  // Page content with fallbacks
  const titleTemplate = content.publicationsTitle || '{count} publications since {year}'
  const pageTitle = titleTemplate
    .replace('{count}', publications.length)
    .replace('{year}', sinceYear)
  const description = (content.publicationsDescription || '').trim()

  return (
    <main className="max-w-[1400px] mx-auto px-6 md:px-12 py-12 space-y-8">
      <header>
        <h1 className="text-4xl font-bold tracking-tight">
          {pageTitle}
        </h1>
        {description && (
          <p className="text-[#666] mt-3 max-w-2xl">{description}</p>
        )}
        <p className="text-xs text-[#888] mt-2">
          {meta?.generatedAt ? `Updated ${formatGeneratedAt(meta.generatedAt)}` : 'Cache not yet generated'}
        </p>
        {publications.length > 0 && (
          <Link href="/year-in-review" prefetch={false} className="arrow-link text-[13px] mt-4 w-fit">
            {yearInReviewLetter.name}: news from {yearInReviewLetter.fromYear} to {yearInReviewLetter.toYear}, and who wrote with whom
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M5 12h14M12 5l7 7-7 7"/>
            </svg>
          </Link>
        )}
      </header>

      {publications.length === 0 && (
        <p className="text-[#666]">No publications found yet. Add PubMed queries to researchers or an affiliation in Site Settings.</p>
      )}

      {publications.length > 0 && (
        <PublicationsBrowser
          publications={buildPublicationBrowserRecords(publications)}
          researchers={researcherChips}
          provenance={pickProvenanceForPublications(publications, provenance)}
          altmetricEnabled={altmetricEnabled}
        />
      )}
    </main>
  )
}
