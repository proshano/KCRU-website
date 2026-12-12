import { isPublicationExcluded } from './publicationExclusions.js'
import { getPublicationKey } from './publicationIdentity.js'

// This is a public response, shared by the full list and every researcher profile.
// Keep only the two fields deferred by buildPublicationBrowserRecords.
export function getPublicationYearDetails(publications) {
  const details = {}
  for (const pub of publications) {
    if (isPublicationExcluded(pub)) continue
    const key = getPublicationKey(pub)
    if (key) details[key] = { authors: pub.authors || [], laySummary: pub.laySummary || null }
  }
  return details
}
