import { sanityFetch, queries } from '@/lib/sanity'
import { isResearchDigestPublicEnabled } from '@/lib/researchDigestPublic'
import { getSiteBaseUrl } from '@/lib/seo'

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

function getStaticRoutes(settings, opportunities) {
  return STATIC_ROUTES.filter((route) => {
    if (route === '/research-digest') return isResearchDigestPublicEnabled(settings || {})
    // An empty page has nothing to offer a search engine.
    if (route === '/opportunities') return opportunities?.length > 0
    return true
  })
}

export default async function sitemap() {
  const baseUrl = getSiteBaseUrl()
  // Let failed reads reject so ISR can retain the complete sitemap.
  const today = new Date().toISOString().slice(0, 10)
  const [settings, researchers, trials, news, opportunities] = await Promise.all([
    sanityFetch(queries.publicSiteSettings),
    sanityFetch(queries.sitemapResearchers),
    sanityFetch(queries.sitemapTrials),
    sanityFetch(queries.sitemapNews),
    sanityFetch(queries.approvedResearchOpportunities, { today })
  ])

  // Only report a modification date when the content has one. Regenerating
  // the sitemap itself shouldn't mark every page as changed.
  const entries = (section, rows) => (rows || []).map(row => ({
    url: `${baseUrl}/${section}/${row.slug}`,
    lastModified: row._updatedAt || row.publishedAt || undefined,
  }))
  return [
    ...getStaticRoutes(settings, opportunities).map(route => ({ url: `${baseUrl}${route}` })),
    ...entries('team', researchers),
    ...entries('trials', trials),
    ...entries('news', news),
  ]
}
