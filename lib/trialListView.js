import { getTherapeuticAreaLabel } from './communicationOptions.js'
import { listTeamInvestigators, recruitmentSiteNames, resolveStudyTeams } from './studyTeams.js'

export { matchesTrialSearch, normalizeTrialSearchText } from './trialSearch.js'

/**
 * Project a Sanity trialSummary document into the lean record /trials passes to
 * TrialsClient: pre-resolved investigators (with plain avatar URLs), recruitment
 * locations, therapeutic area slugs/labels and additional searchable aliases.
 * Raw siteTeams, legacyTeam, and Sanity photo objects stay on the server.
 */
export function buildTrialListItem(trial, { getAvatarUrl } = {}) {
  const teams = resolveStudyTeams(trial)
  const rawInvestigators = listTeamInvestigators(teams)
  const locations = recruitmentSiteNames(trial)
  const therapeuticAreas = Array.isArray(trial?.therapeuticAreas) ? trial.therapeuticAreas : []
  const areaSlugs = therapeuticAreas.map((area) => area?.slug).filter(Boolean)
  const therapeuticLabels = therapeuticAreas
    .map((area) => getTherapeuticAreaLabel(area?.name))
    .filter(Boolean)
  const therapeuticAliases = therapeuticAreas
    .flatMap((area) => [area?.name, area?.shortLabel])
    .filter((alias) => alias && !therapeuticLabels.includes(alias))
  const sponsor = trial?.ctGovData?.sponsor || trial?.sponsor || null
  const slug = typeof trial?.slug === 'string' ? trial.slug : trial?.slug?.current || ''

  const investigators = rawInvestigators.map(({ key, name, slug: piSlug, siteName, status, photo }) => ({
    key,
    name,
    slug: piSlug || null,
    siteName: siteName || '',
    status,
    photoUrl: photo && typeof getAvatarUrl === 'function' ? getAvatarUrl(photo) : null,
  }))

  return {
    _id: trial?._id,
    slug,
    status: trial?.status || null,
    title: trial?.title || '',
    nctId: trial?.nctId || null,
    sponsor,
    laySummary: trial?.laySummary || '',
    areaSlugs,
    therapeuticLabels,
    therapeuticAliases,
    investigators,
    locations,
  }
}

/**
 * Project a Sanity therapeuticArea document for the /trials filter bar.
 */
export function buildTrialAreaOption(area) {
  return {
    _id: area?._id,
    slug: area?.slug || '',
    icon: area?.icon || null,
    label: getTherapeuticAreaLabel(area?.name) || area?.name || '',
    trialCount: Number(area?.trialCount) || 0,
  }
}
