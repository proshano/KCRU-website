const STUDY_STATUS = {
  recruiting: 'Recruiting',
  coming_soon: 'NotYetRecruiting',
  active_not_recruiting: 'ActiveNotRecruiting',
  completed: 'Completed',
  closed: 'Completed',
}

/**
 * A study as schema.org data for search engines. They skip a property that the type does not
 * have, and MedicalStudy has none for investigators or dates. The page names the investigators,
 * and the registration on ClinicalTrials.gov has the dates.
 */
export function buildStudySchema(trial, { url, description }) {
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'MedicalStudy',
    name: trial.title,
    url,
    relevantSpecialty: 'https://schema.org/Renal',
  }

  if (description) schema.description = description
  if (STUDY_STATUS[trial.status]) schema.status = `https://schema.org/${STUDY_STATUS[trial.status]}`
  if (trial.nctId) {
    schema.identifier = { '@type': 'PropertyValue', propertyID: 'NCT', value: trial.nctId }
    schema.sameAs = `https://clinicaltrials.gov/study/${trial.nctId}`
  }
  if (trial.ctGovData?.sponsor) {
    schema.sponsor = { '@type': 'Organization', name: trial.ctGovData.sponsor }
  }

  const areas = (trial.therapeuticAreas || []).map((area) => area?.name).filter(Boolean)
  if (areas.length) schema.studySubject = areas.map((name) => ({ '@type': 'MedicalEntity', name }))

  // The type takes a region here, so each hospital is a place inside its city.
  const sites = (trial.recruitmentSites || []).filter((site) => site?.name)
  if (sites.length) {
    schema.studyLocation = sites.map((site) => ({
      '@type': 'AdministrativeArea',
      name: [site.city, site.province, 'Canada'].filter(Boolean).join(', '),
      containsPlace: { '@type': 'Place', name: site.name },
    }))
  }
  return schema
}
