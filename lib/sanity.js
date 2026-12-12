import { cache } from 'react'
import { createClient } from '@sanity/client'
import imageUrlBuilder from '@sanity/image-url'

import { RESEARCH_DIGEST_MAX_PAPERS_CEILING } from './researchDigestConfig.js'

const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID
const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET

if (!projectId) {
  throw new Error('Missing NEXT_PUBLIC_SANITY_PROJECT_ID. Set it in the environment.')
}

if (!dataset) {
  throw new Error('Missing NEXT_PUBLIC_SANITY_DATASET. Set it in the environment.')
}

// Read-only client (uses CDN in production)
export const client = createClient({
  projectId,
  dataset,
  apiVersion: '2024-01-01',
  useCdn: process.env.NODE_ENV === 'production',
})

// Read-only client that always asks the live API. Sanity's CDN can answer with the previous
// copy of a document for a short while after a write, so use this for anything read right
// after one: a page rebuilt by a revalidation that follows the write, or a lookup that
// decides between creating and patching. It carries no token, so it never returns drafts.
export const liveClient = createClient({
  projectId,
  dataset,
  apiVersion: '2024-01-01',
  useCdn: false,
})

// Write client for mutations (requires SANITY_API_TOKEN)
export const writeClient = createClient({
  projectId,
  dataset,
  apiVersion: '2024-01-01',
  useCdn: false,
  token: process.env.SANITY_API_TOKEN,
})

// Image URL helper
const builder = imageUrlBuilder(client)

export function urlFor(source) {
  return builder.image(source)
}

// Builds a square cropped avatar URL on the server so client components receive
// plain URL strings instead of pulling @sanity/client and lib/sanity.js into browser bundles.
export function avatarUrlFor(photo, size = 64) {
  if (!photo) return null
  try {
    return urlFor(photo).width(size).height(size).fit('crop').auto('format').url()
  } catch {
    return null
  }
}

// Study teams as pages, emails and the referral route read them (document shape
// in lib/studyTeams.js). A study that predates teams gets `legacyTeam` built from
// its single PI and contact so resolveStudyTeams() treats both the same way.
// `contact` is 'public' (only a contact marked displayPublicly, the default),
// 'full' (server-only callers that route referrals) or 'none' (list pages).
const TEAM_CONTACT_FIELDS = '{ name, role, email, phone, displayPublicly }'

function teamContactProjection(field, contact) {
  if (contact === 'full') return `"contact": ${field} ${TEAM_CONTACT_FIELDS}`
  if (contact === 'none') return '"contact": null'
  return `"contact": select(${field}.displayPublicly == true => ${field} ${TEAM_CONTACT_FIELDS}, null)`
}

export function studyTeamsProjection({ contact = 'public' } = {}) {
  return `
    "siteTeams": siteTeams[] {
      _key,
      status,
      site-> { _id, name, shortName },
      principalInvestigator-> { _id, name, slug, photo },
      principalInvestigatorName,
      acceptsReferrals,
      "canReceiveReferrals": acceptsReferrals == true && defined(contact.email) && contact.email != "",
      ${teamContactProjection('contact', contact)}
    },
    "legacyTeam": select(
      defined(principalInvestigator) || defined(principalInvestigatorName) || defined(localContact) || acceptsReferrals == true => {
        "site": null,
        principalInvestigator-> { _id, name, slug, photo },
        principalInvestigatorName,
        acceptsReferrals,
        "canReceiveReferrals": acceptsReferrals == true && defined(localContact.email) && localContact.email != "",
        ${teamContactProjection('localContact', contact)}
      },
      null
    ),
    recruitmentSites[]-> { _id, name, shortName }
  `
}

// The same teams in payload shape (ids instead of references) for the Study
// Manager and the approvals portal, with every contact field. The legacy fields
// stay at the top level, where resolvePayloadTeams() reads them.
export const STUDY_TEAMS_STAFF_PROJECTION = `
  "siteTeams": siteTeams[] {
    _key,
    status,
    "siteId": site._ref,
    "principalInvestigatorId": principalInvestigator._ref,
    principalInvestigatorName,
    contact ${TEAM_CONTACT_FIELDS},
    acceptsReferrals
  },
  "recruitmentSiteIds": recruitmentSites[]._ref,
  "principalInvestigatorId": principalInvestigator._ref,
  principalInvestigatorName,
  localContact ${TEAM_CONTACT_FIELDS},
  acceptsReferrals
`

// A whole study in payload shape for the Study Manager and the approvals portal:
// the same fields a submission carries, so a submission can be compared with the
// study it changes (summarizeStudyChanges in lib/studyTeams.js).
export const STUDY_STAFF_PROJECTION = `
  _id,
  nctId,
  title,
  "slug": slug.current,
  status,
  studyType,
  phase,
  laySummary,
  emailTitle,
  emailEligibilitySummary,
  inclusionCriteria,
  exclusionCriteria,
  featured,
  sponsorWebsite,
  ctGovData,
  "therapeuticAreaIds": therapeuticAreas[]._ref,
  ${STUDY_TEAMS_STAFF_PROJECTION}
`

// Both the home page and training page include studies starting soon, and legacy closed studies.
export const ACTIVE_STUDY_STATUSES = ['recruiting', 'coming_soon', 'active_not_recruiting', 'closed']

// Common queries
export const queries = {
  // Get all researchers ordered by display order
  allResearchers: `
    *[_type == "researcher"] | order(order asc) {
      _id,
      name,
      slug,
      role,
      category,
      photo,
      email,
      bio,
      pubmedQuery,
      publicationAuthorName,
      publicationAuthorAliases,
      publicationExclusions,
      researchTags,
      twitter,
      linkedin,
      orcid,
      googleScholar,
      github
    }
  `,

  // Home and publication views need names, links and headshots, never biographies
  // or the author-matching settings used by the refresh job.
  researcherCards: `
    *[_type == "researcher"] | order(order asc) {
      _id, name, slug, category, photo
    }
  `,

  // Get single researcher by slug
  researcherBySlug: `
    *[_type == "researcher" && (
      slug.current == $slug ||
      lower(slug.current) == $slugLower ||
      string(slug) == $slug ||
      lower(string(slug)) == $slugLower ||
      lower(slug.current) match $slugPattern
    )][0] {
      _id,
      _updatedAt,
      name,
      slug,
      role,
      category,
      photo,
      email,
      bio,
      pubmedQuery,
      publicationAuthorName,
      publicationAuthorAliases,
      publicationExclusions,
      researchTags,
      twitter,
      linkedin,
      orcid,
      googleScholar,
      github,
      seo {
        description,
        generatedAt,
        source
      },
      "studies": *[
        _type == "trialSummary" &&
        (principalInvestigator._ref == ^._id || ^._id in siteTeams[].principalInvestigator._ref)
      ] | order(status asc, title asc) {
        _id,
        title,
        slug,
        status,
        nctId,
        laySummary,
        ctGovData,
        "therapeuticAreas": therapeuticAreas[]-> { _id, name, shortLabel, slug }
      }
    }
  `,

  // Get recent news posts
  recentNews: `
    *[_type == "newsPost"] | order(publishedAt desc)[0...10] {
      _id,
      title,
      slug,
      publishedAt,
      excerpt,
      featuredImage,
      author-> { name, slug }
    }
  `,

  // Get all news posts
  allNews: `
    *[_type == "newsPost"] | order(publishedAt desc) {
      _id,
      title,
      slug,
      publishedAt,
      excerpt,
      featuredImage,
      author-> { name, slug }
    }
  `,

  // Get single news post by slug
  newsPostBySlug: `
    *[_type == "newsPost" && slug.current == $slug][0] {
      _id,
      _updatedAt,
      title,
      slug,
      publishedAt,
      excerpt,
      body,
      featuredImage,
      author-> { name, slug, photo },
      tags,
      seo {
        description,
        generatedAt,
        source
      }
    }
  `,

  // Lean site settings shared by app/layout.js and all public pages/routes so React
  // cache() deduplicates them into a single Sanity request per render without pulling
  // multi-KB LLM prompts, newsletter copy, or digest source lists.
  publicSiteSettings: `
    *[_type == "siteSettings"][0] {
      _id,
      _updatedAt,
      unitName,
      tagline,
      taglineHighlight,
      taglineHighlights,
      description,
      logo,
      seo {
        title,
        description,
        shareImage,
        llmSummary,
        llmTopics,
        publicationTopics,
        publicationHighlights
      },
      affiliations[]{
        name,
        url,
        logo
      },
      contactEmail,
      phone,
      address,
      socialLinks,
      pubmedAffiliation,
      researchDigest {
        publicEnabled
      },
      trialMatchingAssistant {
        enabled
      },
      altmetric {
        enabled
      }
    }
  `,

  // Minimal settings needed by the trial matching assistant API routes.
  trialMatchingSettings: `
    *[_type == "siteSettings"][0] {
      llmProvider,
      llmModel,
      trialSummaryLlmProvider,
      trialSummaryLlmModel,
      trialMatchingAssistant {
        enabled,
        llmProvider,
        llmModel
      }
    }
  `,

  // Get full site settings (admin, background jobs, and LLM pipelines)
  siteSettings: `
    *[_type == "siteSettings"][0] {
      _id,
      _updatedAt,
      unitName,
      tagline,
      taglineHighlight,
      taglineHighlights,
      description,
      logo,
      seo {
        title,
        description,
        shareImage,
        llmSummary,
        llmTopics,
        llmGeneratedAt,
        publicationTopics,
        publicationHighlights,
        publicationGeneratedAt
      },
      llmProvider,
      llmModel,
      llmSystemPrompt,
      trialSummaryLlmProvider,
      trialSummaryLlmModel,
      trialSummarySystemPrompt,
      trialCommunicationsLlmProvider,
      trialCommunicationsLlmModel,
      trialCommunicationsTitlePrompt,
      trialCommunicationsEligibilityPrompt,
      llmConcurrency,
      llmDelayMs,
      llmClassificationProvider,
      llmClassificationModel,
      llmClassificationPrompt,
      publicationClassification{
        backend,
        backendUpdatedAt,
        backendUpdatedBy,
        jevThresholdTopics,
        jevThresholdStudyDesign,
        jevThresholdMethodologicalFocus,
        jevThresholdExclude,
        thresholdsSource,
        thresholdsUpdatedAt
      },
      studyUpdates{
        subjectTemplate,
        introText,
        emptyIntroText,
        outroText,
        signature,
        maxStudies,
        sendEmpty
      },
      publicationNewsletter{
        subjectTemplate,
        introText,
        emptyIntroText,
        outroText,
        signature,
        windowDays,
        maxPublications,
        sendEmpty,
        lastGlobalSentAt
      },
      publicationAttributionReview{
        enabled
      },
      researchDigest{
        publicEnabled,
        subjectTemplate,
        introText,
        emptyIntroText,
        outroText,
        signature,
        maxPapers,
        maxOpportunities,
        minPriorityScore,
        carryoverDays,
        automaticSelection,
        sendEmpty,
        pilotMode,
        pilotRecipients,
        llmProvider,
        llmModel,
        journalGroups[]{
          title,
          journals
        },
        opportunitySources[]{
          name,
          url,
          type,
          topics,
          enabled
        }
      },
      affiliations[]{
        name,
        url,
        logo
      },
      contactEmail,
      replyToEmail,
      phone,
      address,
      institutionAffiliation,
      socialLinks,
      pubmedAffiliation,
      trialMatchingAssistant {
        enabled,
        llmProvider,
        llmModel
      },
      altmetric {
        enabled
      }
    }
  `,

  // Get capabilities (for sponsors page)
  capabilities: `
    *[_type == "capabilities"][0] {
      headline,
      introduction,
      therapeuticAreas,
      coreCapabilities,
      infrastructure,
      patientVolume,
      trackRecord,
      regulatoryExperience,
      previousSponsors,
      additionalServices,
      contactName,
      contactEmail,
      contactPhone
    }
  `,

  // Get referral info (for physicians page)
  referralInfo: `
    *[_type == "referralInfo"][0] {
      headline,
      introduction,
      clinicalServices,
      researchReferrals,
      howToRefer,
      referralFax,
      referralPhone,
      referralEmail,
      referralFormUrl,
      "referralFormFile": referralForm.asset->url,
      urgentReferrals,
      geographicArea
    }
  `,

  // The home page counts by status. Only recruiting studies appear on its card.
  homepageTrials: `
    *[_type == "trialSummary"] | order(_createdAt desc, title asc) {
      status,
      status == "recruiting" => {
        _id, title, slug,
        ${studyTeamsProjection({ contact: 'none' })}
      }
    }
  `,

  // Get trial summaries (public). Newest first: the list page groups them by status
  // itself, and within a group the study added most recently leads.
  trialSummaries: `
    *[_type == "trialSummary"] | order(_createdAt desc, title asc) {
      _id,
      nctId,
      title,
      slug,
      status,
      laySummary,
      therapeuticAreas[]-> { _id, name, shortLabel, "slug": slug.current, color },
      ${studyTeamsProjection({ contact: 'none' })},
      featured,
      ctGovData {
        sponsor,
        url
      }
    }
  `,

  trialMatchingStudies: `
    *[
      _type == "trialSummary" &&
      status == "recruiting"
    ] | order(status asc, title asc) {
      _id,
      title,
      "slug": slug.current,
      status,
      laySummary,
      inclusionCriteria
    }
  `,

  // Get single trial by slug (public detail page)
  trialBySlug: `
    *[_type == "trialSummary" && slug.current == $slug][0] {
      _id,
      _updatedAt,
      nctId,
      title,
      slug,
      status,
      laySummary,
      seo {
        description,
        generatedAt,
        source
      },
      inclusionCriteria,
      exclusionCriteria,
      therapeuticAreas[]-> { _id, name, shortLabel, "slug": slug.current, color },
      ${studyTeamsProjection()},
      sponsorWebsite,
      ctGovData {
        officialTitle,
        briefSummary,
        sponsor,
        enrollmentCount,
        startDate,
        completionDate,
        url
      }
    }
  `,

  // Get therapeutic areas for filtering
  therapeuticAreas: `
    *[_type == "therapeuticArea" && active == true] | order(order asc, name asc) {
      _id,
      name,
      shortLabel,
      "slug": slug.current,
      color,
      icon,
      "trialCount": count(*[_type == "trialSummary" && references(^._id) && status != "completed"])
    }
  `,

  therapeuticAreasMinimal: `
    *[_type == "therapeuticArea" && active == true] | order(order asc, name asc) {
      _id,
      name,
      shortLabel,
      "slug": slug.current
    }
  `,

  // Every team's contact for a trial (server-only: routes referrals)
  trialCoordinator: `
    *[_type == "trialSummary" && slug.current == $slug][0] {
      _id,
      title,
      status,
      ${studyTeamsProjection({ contact: 'full' })}
    }
  `,

  // Read the full training copy only for /training, its metadata and Markdown.
  trainingPage: `
    *[_type == "pageContent"][0] {
      trainingEyebrow,
      trainingTitle,
      trainingDescription,
      trainingOverview,
      "trainingCounts": {
        "investigators": count(*[_type == "researcher" && lower(coalesce(category, "clinical")) in ["clinical", "investigator", ""]]),
        "studies": count(*[_type == "trialSummary" && status in ${JSON.stringify(ACTIVE_STUDY_STATUSES)}]),
        "hospitals": count(*[_type == "site" && active == true && coordinatesStudies == true &&
          city == "London" && type in ["academic_hospital", "community_hospital"]])
      },
      trainingTeamLabel,
      trainingStudiesLabel,
      trainingLearningTitle,
      trainingLearningIntro,
      trainingTopics[] { _key, title, description },
      trainingInquiryTitle,
      trainingInquiryText,
      trainingInquiryLabel
    }
  `,

  // Get open trainee opportunities
  openOpportunities: `
    *[_type == "traineeOpportunity" && status in ["open", "ongoing"]] | order(type asc) {
      _id,
      title,
      slug,
      type,
      status,
      researchArea,
      supervisor[]-> { name },
      funding,
      startDate,
      deadline,
      contactEmail
    }
  `,

  researchDigestIssues: `
    *[_type == "researchDigestIssue" && status in ["approved", "sent"]] | order(date desc)[0...20] {
      _id,
      title,
      date,
      "slug": slug.current,
      status,
      intro,
      approvedAt,
      sentAt,
      "paperCount": count(*[_type == "researchDigestPaper" && issueDate == ^.date && approvalStatus == "approved" && autoSelectionExcluded != true][0...${RESEARCH_DIGEST_MAX_PAPERS_CEILING}])
    }
  `,

  researchDigestIssueBySlug: `
    *[_type == "researchDigestIssue" && slug.current == $slug && status in ["approved", "sent"]][0] {
      _id,
      title,
      date,
      "slug": slug.current,
      status,
      intro,
      approvedAt,
      sentAt,
      "papers": *[_type == "researchDigestPaper" && issueDate == ^.date && approvalStatus == "approved" && autoSelectionExcluded != true] | order(priorityScore desc, tier asc, journal asc, title asc)[0...${RESEARCH_DIGEST_MAX_PAPERS_CEILING}] {
        _id,
        pmid,
        doi,
        title,
        authors,
        journal,
        pubDate,
        year,
        url,
        matchedJournalGroups,
        tier,
        whyItMatters,
        summary,
        topics
      }
    }
  `,

  approvedResearchOpportunities: `
    *[_type == "researchOpportunity" && approvalStatus == "approved" && status in ["open", "upcoming"] && (!defined(deadline) || deadline >= $today)] | order(deadline asc, title asc) {
      _id,
      type,
      status,
      sourceName,
      title,
      description,
      deadline,
      eligibility,
      url,
      topics,
      approvedAt
    }
  `,

  // Get all active sites
  sites: `
    *[_type == "site" && active == true] | order(order asc) {
      _id,
      name,
      shortName,
      type,
      city,
      province,
      capabilities,
      patientVolume,
      coordinatesStudies,
      recruitsPatients
    }
  `,

  // Get site summary for capabilities page
  siteSummary: `
    {
      "sites": *[_type == "site" && active == true] | order(order asc) {
        name,
        shortName,
        type,
        city,
        capabilities,
        patientVolume
      },
      "totalHD": math::sum(*[_type == "site" && active == true].patientVolume.hemodialysis),
      "totalPD": math::sum(*[_type == "site" && active == true].patientVolume.peritoneal),
      "totalCKD": math::sum(*[_type == "site" && active == true].patientVolume.ckd),
      "siteCount": count(*[_type == "site" && active == true])
    }
  `,

  // Get page content (headers, descriptions for all pages)
  pageContent: `
    *[_type == "pageContent"][0] {
      studiesEyebrow,
      studiesTitle,
      studiesDescription,
      teamEyebrow,
      teamTitle,
      teamDescription,
      publicationsTitle,
      publicationsDescription,
      newsEyebrow,
      newsTitle,
      newsDescription,
      contactTitle,
      contactDescription,
      contactLocationsTitle,
      trainingTitle
    }
  `,

  sitemapResearchers: `
    *[_type == "researcher" && defined(slug.current)] {
      "slug": slug.current,
      _updatedAt
    }
  `,

  sitemapTrials: `
    *[_type == "trialSummary" && defined(slug.current)] {
      "slug": slug.current,
      _updatedAt
    }
  `,

  sitemapNews: `
    *[_type == "newsPost" && defined(slug.current)] {
      "slug": slug.current,
      _updatedAt,
      publishedAt
    }
  `,

  seoNewsPosts: `
    *[_type == "newsPost"] | order(_updatedAt desc) {
      _id,
      _updatedAt,
      title,
      slug,
      excerpt,
      body,
      tags,
      seo {
        description,
        generatedAt,
        source
      }
    }
  `,

  seoResearchers: `
    *[_type == "researcher"] | order(_updatedAt desc) {
      _id,
      _updatedAt,
      name,
      slug,
      role,
      category,
      bio,
      researchTags,
      seo {
        description,
        generatedAt,
        source
      }
    }
  `,

  seoTrials: `
    *[_type == "trialSummary"] | order(_updatedAt desc) {
      _id,
      _updatedAt,
      title,
      slug,
      status,
      laySummary,
      therapeuticAreas[]-> { name },
      ${studyTeamsProjection({ contact: 'none' })},
      ctGovData {
        officialTitle,
        briefSummary,
        sponsor
      },
      seo {
        description,
        generatedAt,
        source
      }
    }
  `,

  // Get contact page locations
  contactLocations: `
    *[_type == "contactLocation"][0] {
      locations[] {
        name,
        address,
        phone,
        fax,
        email,
        note,
        mapUrl
      }
    }
  `,

  // Get contact routing configuration
  contactRouting: `
    *[_type == "contactRouting"][0] {
      options[] {
        key,
        label,
        description,
        email,
        showOceanLink,
        oceanUrl,
        messagePlaceholder,
        successMessage
      }
    }
  `
}

// One Sanity request per query and parameters for the duration of a server render.
// generateMetadata, the root layout and the page each read site settings, and the
// Sanity client uses its own HTTP transport, so Next's fetch memoization does not
// apply to it. React's cache() is scoped to the render; outside one (API routes,
// scripts) it is a plain call, so those still read fresh data every time.
const memoizedFetch = cache((query, paramsJson) => client.fetch(query, JSON.parse(paramsJson)))

// Fetch helper
export async function sanityFetch(query, params = {}) {
  return memoizedFetch(query, JSON.stringify(params ?? {}))
}

// Turns the {slug} rows of the sitemap queries into generateStaticParams() entries.
export function toSlugParams(rows) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => (typeof row?.slug === 'string' ? row.slug.trim() : ''))
    .filter(Boolean)
    .map((slug) => ({ slug }))
}
