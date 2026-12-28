import Link from 'next/link'
import { avatarUrlFor, liveClient, sanityFetch, queries } from '@/lib/sanity'
import TrialsClient from './TrialsClient'
import { buildOpenGraph, buildTwitterMetadata, normalizeDescription, resolveSiteTitle } from '@/lib/seo'
import { isTrialMatchingAssistantEnabled } from '@/lib/trialMatchingSettings'
import { buildTrialAreaOption, buildTrialListItem } from '@/lib/trialListView'

// Revalidate every 30 minutes
export const revalidate = 1800

export async function generateMetadata() {
  const [settingsRaw, pageContentRaw] = await Promise.all([
    sanityFetch(queries.publicSiteSettings),
    sanityFetch(queries.pageContent)
  ])

  const settings = settingsRaw || {}
  const content = pageContentRaw || {}
  const siteTitle = resolveSiteTitle(settings)
  const title = content.studiesTitle || 'Clinical Studies'
  const description = normalizeDescription(
    content.studiesDescription || `Explore clinical studies from ${siteTitle}.`
  )
  const canonical = '/trials'

  return {
    title,
    description,
    alternates: {
      canonical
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

// The ?area= filter is read in the browser (AreaParamSync in TrialsClient) so this page
// stays prerendered; reading searchParams here would render it on every request.
export default async function TrialsPage() {
  // Saving or removing a study rebuilds this page right away. Sanity's CDN can still answer with
  // the previous copy then, so the studies and the areas' study counts come from the live API.
  const [trialsRaw, areasRaw, pageContentRaw, settingsRaw] = await Promise.all([
    liveClient.fetch(queries.trialSummaries),
    liveClient.fetch(queries.therapeuticAreas),
    sanityFetch(queries.pageContent),
    sanityFetch(queries.publicSiteSettings),
  ])

  const getAvatarUrl = (photo) => avatarUrlFor(photo, 64)
  const allTrials = (Array.isArray(trialsRaw) ? trialsRaw : []).map((trial) =>
    buildTrialListItem(trial, { getAvatarUrl })
  )
  const areas = (Array.isArray(areasRaw) ? areasRaw : []).map(buildTrialAreaOption)
  const content = pageContentRaw || {}
  const settings = settingsRaw || {}
  const isTrialMatchingEnabled = isTrialMatchingAssistantEnabled(settings)

  // Page content with fallbacks
  const eyebrowRaw = Object.prototype.hasOwnProperty.call(content, 'studiesEyebrow')
    ? content.studiesEyebrow
    : 'Clinical Research'
  const title = content.studiesTitle || 'Active Studies'
  const descriptionRaw = Object.prototype.hasOwnProperty.call(content, 'studiesDescription')
    ? content.studiesDescription
    : 'The details on this site are oriented to healthcare providers. Please contact us if you have questions about eligibility for your patients.'
  const eyebrow = (eyebrowRaw || '').trim()
  const description = (descriptionRaw || '').trim()

  return (
    <main className="max-w-[1400px] mx-auto px-6 md:px-12 py-12">
      {/* Header */}
      <header className="mb-10">
        {eyebrow && (
          <p className="text-sm font-semibold text-purple uppercase tracking-wide mb-2">
            {eyebrow}
          </p>
        )}
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-4">
          {title}
        </h1>
        {description && (
          <p className="text-lg text-gray-600 max-w-2xl">
            {description}
          </p>
        )}
        <div className="mt-4 flex flex-wrap items-center gap-4">
          {isTrialMatchingEnabled && (
            <p className="text-sm text-gray-600">
              Use the trial matching assistant in the bottom-right corner to narrow down actively recruiting studies.
            </p>
          )}
          <Link
            href="/trials/manage"
            prefetch={false}
            className="text-sm font-medium text-purple hover:text-purple/80"
          >
            Manage studies
          </Link>
        </div>
      </header>

      {/* Client-side interactive content with search */}
      <TrialsClient
        allTrials={allTrials}
        areas={areas}
      />
    </main>
  )
}
