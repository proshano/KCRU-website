import { readDisplayCache } from '@/lib/pubmedCache'
import { sanityFetch, queries } from '@/lib/sanity'
import { getSiteBaseUrl, normalizeDescription, resolveSiteTitle } from '@/lib/seo'
import { buildPublicationFeedXml, selectFeedPublications } from '@/lib/publicationFeed'

// Kept in sync with /publications and refreshed immediately after each
// PubMed refresh via /api/pubmed/revalidate so new papers reach the
// downstream Zapier/LinkedIn automation quickly.
export const revalidate = 3600

export async function GET() {
  const [cache, settingsRaw, pageContentRaw, researchersRaw] = await Promise.all([
    readDisplayCache(),
    sanityFetch(queries.publicSiteSettings),
    sanityFetch(queries.pageContent),
    sanityFetch(queries.researcherCards),
  ])

  const settings = settingsRaw || {}
  const content = pageContentRaw || {}
  const researchers = Array.isArray(researchersRaw) ? researchersRaw : []

  const siteTitle = resolveSiteTitle(settings)
  const siteUrl = getSiteBaseUrl()
  const channelDescription = normalizeDescription(content.publicationsDescription, 300) ||
    `New research publications from ${siteTitle}.`

  const items = selectFeedPublications(cache?.publications || [])

  const xml = buildPublicationFeedXml({
    items,
    provenance: cache?.provenance || {},
    researchers,
    siteTitle,
    siteUrl,
    channelDescription,
    lastBuildDate: cache?.generatedAt,
  })

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
    },
  })
}
