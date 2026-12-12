import assert from 'node:assert/strict'
import test from 'node:test'

import { buildTrialAreaOption, buildTrialListItem } from '../lib/trialListView.js'
import { matchesTrialSearch, normalizeTrialSearchText } from '../lib/trialSearch.js'

const sampleTrial = {
  _id: 'trial-1',
  nctId: 'NCT05551234',
  title: 'SGLT2 Inhibition in IgA Nephropathy',
  slug: { current: 'sglt2-igan' },
  status: 'recruiting',
  laySummary: 'Tests whether an oral medication slows kidney decline.',
  featured: true,
  therapeuticAreas: [
    { _id: 'area-gn', name: 'Glomerulonephritis', shortLabel: 'GN', slug: 'glomerulonephritis', color: '#4F2683' },
  ],
  siteTeams: [
    {
      _key: 'team-vh',
      status: 'enrolling',
      site: { _id: 'site-vh', name: 'Victoria Hospital', shortName: 'VH' },
      principalInvestigator: {
        _id: 'res-1',
        name: 'Amit Garg',
        slug: { current: 'amit-garg' },
        photo: { _type: 'image', asset: { _ref: 'image-abc-200x200-jpg' } },
      },
      acceptsReferrals: true,
      canReceiveReferrals: true,
      contact: null,
    },
  ],
  legacyTeam: null,
  recruitmentSites: [
    { _id: 'site-kcc', name: 'Kidney Care Centre', shortName: 'KCC' },
  ],
  ctGovData: {
    sponsor: 'London Health Research',
    url: 'https://clinicaltrials.gov/study/NCT05551234',
  },
}

test('buildTrialListItem projects lean browser fields and drops raw Sanity team/image objects', () => {
  const item = buildTrialListItem(sampleTrial, {
    getAvatarUrl: (photo) => `https://cdn.sanity.io/${photo.asset._ref}`,
  })

  assert.equal(item._id, 'trial-1')
  assert.equal(item.slug, 'sglt2-igan')
  assert.equal(item.status, 'recruiting')
  assert.equal(item.sponsor, 'London Health Research')
  assert.deepEqual(item.areaSlugs, ['glomerulonephritis'])
  assert.deepEqual(item.therapeuticLabels, ['Glomerulonephritis'])
  assert.deepEqual(item.therapeuticAliases, ['GN'])
  assert.deepEqual(item.locations, ['Kidney Care Centre'])
  assert.deepEqual(item.investigators, [
    {
      key: 'team-vh',
      name: 'Amit Garg',
      slug: 'amit-garg',
      siteName: 'Victoria Hospital',
      status: 'enrolling',
      photoUrl: 'https://cdn.sanity.io/image-abc-200x200-jpg',
    },
  ])

  for (const field of ['siteTeams', 'legacyTeam', 'recruitmentSites', 'ctGovData', 'therapeuticAreas', 'featured', 'searchText']) {
    assert.equal(field in item, false, `${field} should not be serialized to /trials client`)
  }
  assert.equal('photo' in item.investigators[0], false, 'raw Sanity photo should not cross to the browser')
})

test('matchesTrialSearch matches across title, NCT, sponsor, investigator, sites, and area short labels', () => {
  const item = buildTrialListItem(sampleTrial)

  const queries = [
    'NCT05551234',
    'amit victoria',
    'kidney care centre',
    'gn sglt2',
    'london health oral',
    'IgA-nephropathy/decline',
  ]

  for (const query of queries) {
    const words = normalizeTrialSearchText(query).split(' ').filter(Boolean)
    assert.equal(matchesTrialSearch(item, words), true, `expected query "${query}" to match`)
  }

  assert.equal(matchesTrialSearch(item, ['dialysis']), false)
  assert.equal(matchesTrialSearch(item, []), true)
})

test('a serialized study matches all teams and area names, including abbreviations without a slug', () => {
  const item = buildTrialListItem({
    ...sampleTrial,
    siteTeams: [
      ...sampleTrial.siteTeams,
      {
        _key: 'team-uh',
        site: { _id: 'site-uh', name: 'University Hospital' },
        principalInvestigatorName: 'Jane Doe',
      },
    ],
    therapeuticAreas: [
      ...sampleTrial.therapeuticAreas,
      { name: 'Pre-dialysis CKD', shortLabel: 'PDC' },
    ],
  })
  const row = Object.freeze(JSON.parse(JSON.stringify(item)))
  const query = 'Garg/Doe Victoria University glomerulonephritis Pre-Dialysis PDC'
  assert.equal(matchesTrialSearch(row, normalizeTrialSearchText(query).split(' ')), true)
  assert.equal(matchesTrialSearch(row, ['pdc', 'missing']), false)
})

test('a refreshed study with the same ID uses its new content for search', () => {
  const original = buildTrialListItem(sampleTrial)
  const updated = { ...original, laySummary: 'Investigating exercise.' }
  assert.equal(matchesTrialSearch(original, ['oral']), true)
  assert.equal(matchesTrialSearch(updated, ['exercise']), true)
  assert.equal(matchesTrialSearch(updated, ['oral']), false)
  assert.equal(matchesTrialSearch(original, ['oral']), true)
})

test('buildTrialAreaOption keeps only the filter pill fields and precomputes display label', () => {
  const option = buildTrialAreaOption({
    _id: 'area-1',
    name: 'Pre-dialysis CKD',
    shortLabel: 'CKD',
    slug: 'pre-dialysis-ckd',
    color: '#4F2683',
    icon: '🫘',
    trialCount: 4,
  })

  assert.deepEqual(option, {
    _id: 'area-1',
    slug: 'pre-dialysis-ckd',
    icon: '🫘',
    label: 'Pre-dialysis CKD',
    trialCount: 4,
  })
})
