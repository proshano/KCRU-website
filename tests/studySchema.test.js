import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { buildStudySchema } from '../lib/studySchema.js'

// What schema.org lists for MedicalStudy, its own properties and the ones it inherits
// (https://schema.org/MedicalStudy). Search engines skip anything else.
const MEDICAL_STUDY_PROPERTIES = new Set([
  'healthCondition', 'sponsor', 'status', 'studyLocation', 'studySubject',
  'code', 'funding', 'guideline', 'legalStatus', 'medicineSystem', 'recognizingAuthority', 'relevantSpecialty', 'study',
  'additionalType', 'alternateName', 'description', 'disambiguatingDescription', 'identifier', 'image',
  'mainEntityOfPage', 'name', 'owner', 'potentialAction', 'sameAs', 'subjectOf', 'url',
])

const study = {
  title: 'A trial of cooler dialysate',
  status: 'recruiting',
  nctId: 'NCT01234567',
  ctGovData: { sponsor: 'Lawson Research Institute', startDate: '2025-01', completionDate: '2028-01' },
  therapeuticAreas: [{ name: 'Hemodialysis' }, null, { name: 'Peritoneal dialysis' }],
  recruitmentSites: [
    { name: 'Victoria Hospital', city: 'London', province: 'Ontario' },
    { name: 'Satellite unit' },
    null,
  ],
}
const page = { url: 'https://example.org/trials/cooler', description: 'Compares two temperatures.' }

test('a study is described with the schema.org type and properties for studies', () => {
  const schema = buildStudySchema(study, page)
  assert.equal(schema['@type'], 'MedicalStudy')
  assert.equal(schema.name, study.title)
  assert.equal(schema.url, page.url)
  assert.equal(schema.description, page.description)
  assert.equal(schema.identifier.value, 'NCT01234567')
  assert.equal(schema.sameAs, 'https://clinicaltrials.gov/study/NCT01234567')
  assert.equal(schema.sponsor.name, 'Lawson Research Institute')
  assert.deepEqual(schema.studySubject.map((area) => area.name), ['Hemodialysis', 'Peritoneal dialysis'])
  for (const key of Object.keys(schema)) {
    assert.ok(key.startsWith('@') || MEDICAL_STUDY_PROPERTIES.has(key), `${key} is not a property of MedicalStudy`)
  }
})

test('the status is one of the addresses schema.org gives for it', () => {
  const statusOf = (status) => buildStudySchema({ title: 'A study', status }, page).status
  assert.equal(statusOf('recruiting'), 'https://schema.org/Recruiting')
  assert.equal(statusOf('coming_soon'), 'https://schema.org/NotYetRecruiting')
  assert.equal(statusOf('active_not_recruiting'), 'https://schema.org/ActiveNotRecruiting')
  assert.equal(statusOf('completed'), 'https://schema.org/Completed')
  assert.equal(statusOf('something else'), undefined)
})

test('each place that recruits is given inside its city', () => {
  assert.deepEqual(buildStudySchema(study, page).studyLocation, [
    { '@type': 'AdministrativeArea', name: 'London, Ontario, Canada', containsPlace: { '@type': 'Place', name: 'Victoria Hospital' } },
    { '@type': 'AdministrativeArea', name: 'Canada', containsPlace: { '@type': 'Place', name: 'Satellite unit' } },
  ])
})

test('a study with little on record leaves the rest out', () => {
  assert.deepEqual(buildStudySchema({ title: 'A new study' }, { url: page.url }), {
    '@context': 'https://schema.org',
    '@type': 'MedicalStudy',
    name: 'A new study',
    url: page.url,
    relevantSpecialty: 'https://schema.org/Renal',
  })
})

test('the study page uses this description of the study', () => {
  const source = readFileSync(new URL('../app/trials/[slug]/page.js', import.meta.url), 'utf8')
  assert.match(source, /<JsonLd data={buildStudySchema\(trial, /)
  assert.ok(!source.includes("'@type'"))
})
