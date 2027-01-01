import { cache } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { notFound, permanentRedirect } from 'next/navigation'
import { liveClient, sanityFetch, queries, toSlugParams, urlFor } from '@/lib/sanity'
import { buildOpenGraph, buildTwitterMetadata, getSiteBaseUrl, normalizeDescription, resolveSiteTitle } from '@/lib/seo'
import JsonLd from '@/app/components/JsonLd'
import {
  listTeamInvestigators,
  publicTeamContact,
  recruitmentSiteNames,
  referralOptionLabel,
  resolveStudyTeams,
  teamLabel,
  teamsAcceptingReferrals,
} from '@/lib/studyTeams'
import ReferralForm from './ReferralForm'

// Each site starts up on its own, so the status card names every team's own status.
const TEAM_STATUS_BADGES = {
  enrolling: { label: 'Recruiting', className: 'bg-emerald-50 text-emerald-800' },
  not_yet_enrolling: { label: 'Starting soon', className: 'bg-amber-50 text-amber-800' },
  closed: { label: 'Closed', className: 'bg-gray-100 text-gray-600' },
}

// Revalidate every 12 hours
export const revalidate = 43200

// Saving or removing a study rebuilds this page right away, and the result is kept for 12 hours.
// Sanity's CDN can still answer with the previous copy then, so the study comes from the live API.
const fetchTrial = cache((slug) => liveClient.fetch(queries.trialBySlug, { slug }))

// Every study page is prerendered at deploy time, so a deploy does not leave the first
// visitor to each study waiting for the render. So are the redirects from the addresses a
// study had before. New studies still render on demand.
export async function generateStaticParams() {
  const studies = await sanityFetch(queries.sitemapTrials)
  const moved = studies.flatMap((study) => study.previousSlugs || []).map((slug) => ({ slug }))
  return toSlugParams([...studies, ...moved])
}

export async function generateMetadata({ params }) {
  const { slug } = await params
  const [trialRaw, settingsRaw] = await Promise.all([
    fetchTrial(slug),
    sanityFetch(queries.publicSiteSettings)
  ])
  
  if (!trialRaw) return { title: 'Study Not Found' }

  const trial = trialRaw
  const settings = settingsRaw || {}
  const siteTitle = resolveSiteTitle(settings)
  const title = trial.title
  const description = normalizeDescription(
    trial.seo?.description ||
    trial.laySummary ||
    `Learn about the ${trial.title} study from ${siteTitle}.`
  )
  const canonical = `/trials/${trial.slug?.current || slug}`
  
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

const statusConfig = {
  recruiting: { 
    label: 'Actively Recruiting', 
    style: 'text-emerald-800 bg-emerald-50 border-emerald-200',
    message: ''
  },
  coming_soon: { 
    label: 'Coming Soon', 
    style: 'text-amber-800 bg-amber-50 border-amber-200',
    message: 'This study will begin recruiting soon.'
  },
  active_not_recruiting: { 
    label: 'Active, Not Recruiting', 
    style: 'text-purple bg-purple/10 border-purple/30',
    message: 'This study is ongoing but no longer accepting new participants.'
  },
  completed: { 
    label: 'Completed', 
    style: 'text-gray-500 bg-gray-50 border-gray-200',
    message: 'This study has been completed.'
  },
}

export default async function TrialDetailPage({ params }) {
  const { slug } = await params
  const trialRaw = await fetchTrial(slug)
  
  if (!trialRaw) notFound()
  
  const trial = trialRaw
  const studySlug = trial.slug?.current || trial.slug
  // The study was found by an address it had before.
  if (studySlug !== slug) permanentRedirect(`/trials/${studySlug}`)

  const config = statusConfig[trial.status] || statusConfig.recruiting
  const isRecruiting = trial.status === 'recruiting'
  const showStatusBanner = !isRecruiting
  const ctGovUrl = trial.ctGovData?.url || (trial.nctId ? `https://clinicaltrials.gov/study/${trial.nctId}` : null)
  // The registry entry and the study's own website sit together in the status card,
  // as matching buttons, rather than the website trailing below the eligibility criteria.
  // The website field may itself hold the registry link, which would repeat the button.
  const studyWebsite = trial.sponsorWebsite && trial.sponsorWebsite !== ctGovUrl ? trial.sponsorWebsite : null
  const externalLinks = [
    ctGovUrl && { href: ctGovUrl, label: 'View on ClinicalTrials.gov' },
    studyWebsite && { href: studyWebsite, label: 'Study website' },
  ].filter(Boolean)
  const recaptchaSiteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || ''
  const baseUrl = getSiteBaseUrl()
  const canonicalUrl = `${baseUrl}/trials/${studySlug}`
  const schemaStatusMap = {
    recruiting: 'Recruiting',
    coming_soon: 'NotYetRecruiting',
    active_not_recruiting: 'ActiveNotRecruiting',
    completed: 'Completed',
    closed: 'Completed'
  }
  const schemaStatus = schemaStatusMap[trial.status]
  const schemaDescription = normalizeDescription(
    trial.seo?.description || trial.laySummary || trial.ctGovData?.briefSummary || `Learn about the ${trial.title} study.`,
    280
  )
  const keywords = (trial.therapeuticAreas || []).map(area => area?.name).filter(Boolean)
  const teams = resolveStudyTeams(trial)
  const investigators = listTeamInvestigators(teams)
  const locations = recruitmentSiteNames(trial)
  // Only the teams that take referrals reach the browser, as a key and a label;
  // the API resolves the contact email from the key.
  const referralTeams = teamsAcceptingReferrals(teams).map((team) => ({
    key: team._key,
    label: referralOptionLabel(team),
  }))
  // With several teams every one is listed with its status, so it is clear which
  // sites are recruiting. A lone recruiting team is listed only when it has a public
  // contact, because the "Actively Recruiting" headline already gives its status.
  const listEveryTeam = teams.length > 1
  const teamBlocks = teams
    .map((team) => ({
      key: team._key,
      siteName: teamLabel(team),
      status: TEAM_STATUS_BADGES[team.status] || TEAM_STATUS_BADGES.closed,
      enrolling: team.status === 'enrolling',
      contact: publicTeamContact(team),
    }))
    .filter((block) => listEveryTeam || !block.enrolling || block.contact)

  const trialSchema = {
    '@context': 'https://schema.org',
    '@type': 'ClinicalTrial',
    name: trial.title,
    url: canonicalUrl
  }

  if (schemaDescription) trialSchema.description = schemaDescription
  if (schemaStatus) trialSchema.status = schemaStatus
  if (trial.nctId) {
    trialSchema.identifier = {
      '@type': 'PropertyValue',
      propertyID: 'NCT',
      value: trial.nctId
    }
  }
  if (trial.ctGovData?.sponsor) {
    trialSchema.sponsor = {
      '@type': 'Organization',
      name: trial.ctGovData.sponsor
    }
  }
  if (investigators.length) {
    const people = investigators.map((pi) => ({ '@type': 'Person', name: pi.name }))
    trialSchema.principalInvestigator = people.length === 1 ? people[0] : people
  }
  if (Array.isArray(trial.recruitmentSites) && trial.recruitmentSites.length) {
    trialSchema.studyLocation = trial.recruitmentSites
      .filter((site) => site?.name)
      .map((site) => ({ '@type': 'Hospital', name: site.name }))
  }
  if (trial.ctGovData?.startDate) trialSchema.startDate = trial.ctGovData.startDate
  if (trial.ctGovData?.completionDate) trialSchema.endDate = trial.ctGovData.completionDate
  if (keywords.length) trialSchema.keywords = keywords.join(', ')

  return (
    <main className="max-w-4xl mx-auto px-6 md:px-12 py-12">
      <JsonLd data={trialSchema} />
      {/* Breadcrumb */}
      <nav className="mb-8">
        <Link href="/trials" prefetch={false} className="text-sm text-gray-500 hover:text-purple transition">
          ← Back to all studies
        </Link>
      </nav>

      {/* Status banner (hidden when recruiting, shown for other statuses) */}
      {showStatusBanner && (
        <div className={`mb-8 p-4 rounded-lg border ${config.style}`}>
          <div className="flex items-center gap-3">
            <span className="font-semibold">{config.label}</span>
          </div>
          <p className="text-sm mt-1 opacity-80">{config.message}</p>
          {externalLinks.length > 0 && (
            <div className="flex flex-wrap gap-3 mt-4">
              {externalLinks.map((link) => (
                <ExternalLinkButton key={link.href} {...link} />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Title section */}
      <header className="mb-10">
        <h1 className="text-3xl md:text-4xl font-bold tracking-tight mb-4">
          {trial.title}
        </h1>
        

        {/* Meta info */}
        {(trial.nctId || trial.ctGovData?.sponsor) && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-gray-500">
            {trial.nctId && (
              <span className="font-mono">{trial.nctId}</span>
            )}
            {trial.ctGovData?.sponsor && (
              <span>Sponsor: {trial.ctGovData.sponsor}</span>
            )}
          </div>
        )}

        {/* One card per study team: its principal investigator over the site the team
            coordinates from, so a study with several teams reads as matched pairs on
            one row rather than chips scattered among the registry details. */}
        {investigators.length > 0 && (
          <div className="mt-5">
            <p className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-[#888]">
              {investigators.length === 1 ? 'Principal investigator' : 'Principal investigators'}
            </p>
            <ul className="flex flex-wrap gap-3">
              {investigators.map((pi) => (
                <li key={pi.key} className="flex">
                  <InvestigatorBadge investigator={pi} />
                </li>
              ))}
            </ul>
          </div>
        )}
        {locations.length > 0 && (
          <p className="mt-4 text-sm text-gray-500">Patients can be seen at: {locations.join(', ')}</p>
        )}
      </header>

      {/* Call-to-action - shown near top for visibility */}
      {isRecruiting && (
        <section className="mb-8 p-6 bg-purple/5 rounded-xl border border-purple/20">
          <div className="flex items-start gap-3 mb-4">
            <span className="relative flex h-3 w-3 mt-1">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
              <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
            </span>
            <div>
              <p className="font-semibold text-emerald-800">{config.label}</p>
              {config.message && <p className="text-sm text-emerald-900/80">{config.message}</p>}
            </div>
          </div>
          
          {/* One row per study team: the site, its own status, and its public contact */}
          {teamBlocks.length > 0 && (
            <ul className="mb-4 space-y-3 text-sm">
              {teamBlocks.map((block) => (
                <li key={block.key}>
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-gray-900">
                      {block.siteName ? `${block.siteName} team` : 'Study team'}
                    </span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${block.status.className}`}>
                      {block.status.label}
                    </span>
                  </p>
                  {block.contact && (
                    <div className="mt-1">
                      {block.contact.name && <p className="font-medium">{block.contact.name}</p>}
                      {block.contact.role && <p className="text-gray-600">{block.contact.role}</p>}
                      <div className="flex flex-wrap gap-4 mt-1">
                        {block.contact.email && (
                          <a href={`mailto:${block.contact.email}`} className="text-purple hover:underline">
                            {block.contact.email}
                          </a>
                        )}
                        {block.contact.phone && (
                          <a href={`tel:${block.contact.phone}`} className="text-purple hover:underline">
                            {block.contact.phone}
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="flex flex-wrap gap-3 mt-4">
            <ReferralForm
              teams={referralTeams}
              studySlug={studySlug}
              recaptchaSiteKey={recaptchaSiteKey}
            />
            {externalLinks.map((link) => (
              <ExternalLinkButton key={link.href} {...link} />
            ))}
          </div>
        </section>
      )}

      {/* Summary */}
      {trial.laySummary && (
        <section className="mb-10">
          <h2 className="text-xl font-bold mb-3">About This Study</h2>
          <p className="text-gray-700 leading-relaxed">{trial.laySummary}</p>
        </section>
      )}

      {/* Eligibility - THE KEY SECTION */}
      <section className="mb-10 p-6 bg-gray-50 rounded-xl border border-gray-200">
        <h2 className="text-xl font-bold mb-4">Who Can Participate?</h2>
        
        {/* Detailed criteria */}
        <div className="grid md:grid-cols-2 gap-6">
          {trial.inclusionCriteria?.length > 0 && (
            <div>
              <h3 className="font-semibold text-emerald-700 mb-3 flex items-center gap-2">
                <span className="text-lg">✓</span> Inclusion Criteria
              </h3>
              <ul className="space-y-2">
                {trial.inclusionCriteria.map((item, i) => (
                  <li key={i} className="flex gap-2 text-sm text-gray-700">
                    <span className="text-emerald-500 flex-shrink-0">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {trial.exclusionCriteria?.length > 0 && (
            <div>
              <h3 className="font-semibold text-red-700 mb-3 flex items-center gap-2">
                <span className="text-lg">✗</span> Exclusion Criteria
              </h3>
              <ul className="space-y-2">
                {trial.exclusionCriteria.map((item, i) => (
                  <li key={i} className="flex gap-2 text-sm text-gray-700">
                    <span className="text-red-400 flex-shrink-0">•</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>
    </main>
  )
}

function ExternalLinkButton({ href, label }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-2 px-5 py-2.5 border border-gray-300 text-gray-700 font-medium rounded-lg hover:bg-gray-50 transition"
    >
      {label} ↗
    </a>
  )
}

// The investigator's name sits over the site whose team they lead, so each card
// is one unambiguous pair and cards of different lengths still line up in a row.
function InvestigatorBadge({ investigator }) {
  const href = investigator.slug ? `/team/${investigator.slug}` : null
  const cardClass = 'flex items-center gap-3 rounded border border-black/[0.08] bg-white px-3 py-2'

  const content = (
    <>
      <Avatar photo={investigator.photo} name={investigator.name} />
      <span className="flex flex-col leading-tight">
        <span className="text-sm font-medium text-purple">{investigator.name}</span>
        {investigator.siteName && <span className="text-xs text-gray-500">{investigator.siteName}</span>}
      </span>
    </>
  )

  return href ? (
    <Link href={href} prefetch={false} className={`${cardClass} transition-colors hover:border-purple`}>
      {content}
    </Link>
  ) : (
    <span className={cardClass}>{content}</span>
  )
}

function Avatar({ photo, name }) {
  if (photo) {
    const src = urlFor(photo).width(80).height(80).fit('crop').url()
    return (
      <Image
        src={src}
        alt={name || ''}
        width={32}
        height={32}
        className="h-8 w-8 flex-shrink-0 rounded-full object-cover"
      />
    )
  }
  return (
    <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[#E8E5E0] text-sm font-semibold text-[#888]">
      {name?.slice(0, 1)?.toUpperCase() || '?'}
    </span>
  )
}
