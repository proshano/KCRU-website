import { sanityFetch, queries } from '@/lib/sanity'
import { isResearchDigestPublicEnabled } from '@/lib/researchDigestPublic'
import { getSiteBaseUrl } from '@/lib/seo'
import { getPublicationsSinceYear } from '@/lib/publicationsDisplay'
import { listYearInReviewYears } from '@/lib/yearInReview'

export const revalidate = 3600

const STATIC_ROUTES = [
  '/',
  '/trials',
  '/team',
  '/publications',
  '/year-in-review',
  '/research-digest',
  '/opportunities',
  '/news',
  '/updates',
  '/contact',
  '/training',
  '/capabilities',
  '/privacy',
  '/accessibility',
  '/llms.txt'
]

function getStaticRoutes(settings = {}) {
  if (isResearchDigestPublicEnabled(settings)) return STATIC_ROUTES
  return STATIC_ROUTES.filter((route) => route !== '/research-digest')
}

export default async function sitemap() {
  const baseUrl = getSiteBaseUrl()
  // Let failed reads reject so ISR can retain the complete sitemap.
  const [settings, researchers, trials, news] = await Promise.all([
    sanityFetch(queries.publicSiteSettings),
    sanityFetch(queries.sitemapResearchers),
    sanityFetch(queries.sitemapTrials),
    sanityFetch(queries.sitemapNews)
  ])

  // Only report a modification date when the content has one. Regenerating
  // the sitemap itself shouldn't mark every page as changed.
  const entries = (section, rows) => (rows || []).map(row => ({
    url: `${baseUrl}/${section}/${row.slug}`,
    lastModified: row._updatedAt || row.publishedAt || undefined,
  }))
  return [
    ...getStaticRoutes(settings).map(route => ({ url: `${baseUrl}${route}` })),
    ...listYearInReviewYears({ sinceYear: getPublicationsSinceYear() })
      .map(year => ({ url: `${baseUrl}/year-in-review/${year}` })),
    ...entries('team', researchers),
    ...entries('trials', trials),
    ...entries('news', news),
  ]
}
