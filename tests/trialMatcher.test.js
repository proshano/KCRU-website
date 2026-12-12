import assert from 'node:assert/strict'
import test from 'node:test'

import { matchTrialToPatient, rankTrialMatches } from '../lib/trialMatcher.js'
import { parseUrineProteinProfileFromText } from '../lib/urineProtein.js'

const baseTrial = {
  _id: 'trial-1',
  title: 'Stage 4 CKD Diabetes Study',
  slug: 'stage-4-ckd-diabetes-study',
  status: 'recruiting',
  laySummary: 'Study for adults with stage 4 chronic kidney disease and diabetes.',
  inclusionCriteria: [
    'Adults with chronic kidney disease stage 4',
    'Type 2 diabetes',
    'eGFR 15 to 30 mL/min/1.73 m2',
    'Not receiving dialysis',
  ],
}

test('returns a match when study text aligns with the reported population', () => {
  const result = matchTrialToPatient(baseTrial, {
    populationTags: ['chronic_kidney_disease', 'diabetes'],
    hasDiabetes: true,
    egfr: 24,
  })

  assert.equal(result.decision, 'match')
  assert.equal(result.mismatchReasons.length, 0)
  assert.ok(result.matchedReasons.some((reason) => reason.includes('chronic kidney disease')))
})

test('returns possible when patient context exists but the study text is generic', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-generic',
      title: 'General Kidney Study',
      slug: 'general-kidney-study',
      status: 'recruiting',
      laySummary: 'General kidney outcomes study for adults.',
      inclusionCriteria: ['Adults with kidney disease'],
    },
    {
      ageYears: 54,
      egfr: 28,
    }
  )

  assert.equal(result.decision, 'possible')
  assert.equal(result.mismatchReasons.length, 0)
})

test('returns insufficient_info when the patient profile is still empty', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-blank',
      title: 'General Kidney Study',
      slug: 'general-kidney-study',
      status: 'recruiting',
      laySummary: 'Broad kidney study.',
      inclusionCriteria: ['Adults with kidney disease'],
    },
    {}
  )

  assert.equal(result.decision, 'insufficient_info')
  assert.equal(result.matchedReasons.length, 0)
})

test('returns unlikely from study text when the diagnosis clearly targets a different disease', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-result',
      title:
        'A Study to Evaluate Frexalimab in Participants With Primary Focal Segmental Glomerulosclerosis or Minimal Change Disease (RESULT)',
      slug: 'result',
      status: 'recruiting',
      laySummary: 'Umbrella study in primary FSGS or MCD.',
      inclusionCriteria: ['Participants with primary focal segmental glomerulosclerosis or minimal change disease'],
    },
    {
      ageYears: 25,
      sex: 'female',
      populationTags: ['iga_nephropathy', 'chronic_kidney_disease', 'glomerular_disease'],
      dialysisStatus: 'not_on_dialysis',
      transplantStatus: 'no_transplant',
      egfr: 35,
      hasProteinuria: true,
    }
  )

  assert.equal(result.decision, 'unlikely')
  assert.ok(result.mismatchReasons.some((reason) => reason.includes('different kidney disease')))
})

test('returns unlikely for dialysis-focused study when the patient is predialysis', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-levil',
      title: 'An Extension to Assess the Effect of Expanded Dialysis on Patient Reported Symptoms Using LEVIL',
      slug: 'levil',
      status: 'recruiting',
      inclusionCriteria: ['Adults receiving dialysis'],
    },
    {
      ageYears: 29,
      sex: 'female',
      populationTags: ['iga_nephropathy'],
      dialysisStatus: 'not_on_dialysis',
      transplantStatus: 'no_transplant',
      egfr: 45,
    }
  )

  assert.equal(result.decision, 'unlikely')
  assert.ok(result.mismatchReasons.some((reason) => reason.includes('dialysis')))
})

test('returns unlikely for transplant-only study when the patient is not a transplant recipient', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-shamrock',
      title: 'Efgartigimod in Kidney Transplant Recipients With Antibody-Mediated Rejection (AMR) (Shamrock)',
      slug: 'shamrock',
      status: 'recruiting',
      inclusionCriteria: ['Kidney transplant recipients with antibody-mediated rejection'],
    },
    {
      ageYears: 25,
      populationTags: ['iga_nephropathy'],
      transplantStatus: 'no_transplant',
    }
  )

  assert.equal(result.decision, 'unlikely')
  assert.ok(result.mismatchReasons.some((reason) => reason.includes('transplant')))
})

test('returns unlikely when eGFR text criteria conflict with the reported eGFR', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-lupus-egfr',
      title: 'Lupus Nephritis eGFR Study',
      slug: 'lupus-egfr-study',
      status: 'recruiting',
      laySummary: 'Study in active lupus nephritis.',
      inclusionCriteria: [
        'Female participants with active lupus nephritis',
        'eGFR 20 to 60 mL/min/1.73 m2',
      ],
    },
    {
      ageYears: 34,
      sex: 'female',
      diagnosis: 'Lupus nephritis',
      egfr: 90,
    }
  )

  assert.equal(result.decision, 'unlikely')
  assert.ok(result.mismatchReasons.some((reason) => reason.includes('eGFR')))
})

test('returns possible when diagnosis aligns but a required eGFR value is missing', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-lupus-missing-egfr',
      title: 'Lupus Nephritis eGFR Study',
      slug: 'lupus-missing-egfr-study',
      status: 'recruiting',
      laySummary: 'Study in active lupus nephritis.',
      inclusionCriteria: [
        'Female participants with active lupus nephritis',
        'eGFR 20 to 60 mL/min/1.73 m2',
      ],
    },
    {
      ageYears: 34,
      sex: 'female',
      diagnosis: 'Lupus nephritis',
    }
  )

  assert.equal(result.decision, 'possible')
  assert.ok(result.missingReasons.some((reason) => reason.includes('eGFR')))
})

test('keeps a study possible when reported ACR is near the trial threshold', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-acr-near',
      title: 'CKD Albuminuria Study',
      slug: 'ckd-albuminuria-study',
      status: 'recruiting',
      laySummary: 'Study in chronic kidney disease with albuminuria.',
      inclusionCriteria: [
        'Adults with chronic kidney disease',
        'UACR at least 30 mg/mmol',
        'eGFR 20 to 60 mL/min/1.73 m2',
      ],
    },
    {
      ageYears: 58,
      populationTags: ['chronic_kidney_disease'],
      egfr: 32,
      urineProtein: parseUrineProteinProfileFromText('ACR 28 mg/mmol', {
        defaultUnit: 'mg_per_mmol',
      }),
    }
  )

  assert.equal(result.decision, 'possible')
  assert.equal(result.mismatchReasons.length, 0)
  assert.ok(result.missingReasons.some((reason) => reason.includes('study threshold')))
})

test('returns unlikely when reported urine protein is clearly below a required threshold', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-acr-low',
      title: 'CKD Albuminuria Study',
      slug: 'ckd-albuminuria-study',
      status: 'recruiting',
      laySummary: 'Study in chronic kidney disease with albuminuria.',
      inclusionCriteria: [
        'Adults with chronic kidney disease',
        'UACR at least 30 mg/mmol',
        'eGFR 20 to 60 mL/min/1.73 m2',
      ],
    },
    {
      ageYears: 58,
      populationTags: ['chronic_kidney_disease'],
      egfr: 32,
      urineProtein: parseUrineProteinProfileFromText('ACR 1 mg/mmol', {
        defaultUnit: 'mg_per_mmol',
      }),
    }
  )

  assert.equal(result.decision, 'unlikely')
  assert.ok(result.mismatchReasons.some((reason) => reason.includes('urine protein threshold')))
})

test('supports timed proteinuria study thresholds conservatively', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-protein-day-near',
      title: 'Glomerular Disease Proteinuria Study',
      slug: 'glomerular-proteinuria-study',
      status: 'recruiting',
      laySummary: 'Study in glomerular disease with persistent proteinuria.',
      inclusionCriteria: [
        'Adults with glomerular disease',
        'Proteinuria greater than or equal to 1 g/day',
      ],
    },
    {
      ageYears: 42,
      populationTags: ['glomerular_disease'],
      urineProtein: parseUrineProteinProfileFromText('proteinuria 0.92 g/day', {
        defaultUnit: 'mg_per_mmol',
      }),
    }
  )

  assert.equal(result.decision, 'possible')
  assert.equal(result.mismatchReasons.length, 0)
  assert.ok(result.missingReasons.some((reason) => reason.includes('study threshold')))
})

test('can compare a timed protein threshold against an estimated value from ACR', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-protein-day-estimated',
      title: 'Glomerular Disease Proteinuria Study',
      slug: 'glomerular-proteinuria-study',
      status: 'recruiting',
      laySummary: 'Study in glomerular disease with persistent proteinuria.',
      inclusionCriteria: [
        'Adults with glomerular disease',
        'Proteinuria greater than or equal to 1 g/day',
      ],
    },
    {
      ageYears: 42,
      populationTags: ['glomerular_disease'],
      urineProtein: parseUrineProteinProfileFromText('ACR 120 mg/mmol', {
        defaultUnit: 'mg_per_mmol',
      }),
    }
  )

  assert.notEqual(result.decision, 'unlikely')
})

test('keeps a thresholded study possible when proteinuria is only reported qualitatively', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-protein-qualitative',
      title: 'Glomerular Disease Proteinuria Study',
      slug: 'glomerular-proteinuria-study',
      status: 'recruiting',
      laySummary: 'Study in glomerular disease with persistent proteinuria.',
      inclusionCriteria: [
        'Adults with glomerular disease',
        'Proteinuria greater than or equal to 1 g/day',
      ],
    },
    {
      ageYears: 42,
      populationTags: ['glomerular_disease'],
      hasProteinuria: true,
      urineProtein: parseUrineProteinProfileFromText('proteinuria present'),
    }
  )

  assert.equal(result.decision, 'possible')
  assert.equal(result.mismatchReasons.length, 0)
  assert.ok(result.missingReasons.some((reason) => reason.includes('quantitative urine protein value')))
})

test('returns unlikely when a study requires proteinuria but the user reports none', () => {
  const result = matchTrialToPatient(
    {
      _id: 'trial-protein-none',
      title: 'Glomerular Disease Proteinuria Study',
      slug: 'glomerular-proteinuria-study',
      status: 'recruiting',
      laySummary: 'Study in glomerular disease with persistent proteinuria.',
      inclusionCriteria: [
        'Adults with glomerular disease',
        'Proteinuria greater than or equal to 1 g/day',
      ],
    },
    {
      ageYears: 42,
      populationTags: ['glomerular_disease'],
      hasProteinuria: false,
      urineProtein: parseUrineProteinProfileFromText('no proteinuria'),
    }
  )

  assert.equal(result.decision, 'unlikely')
  assert.ok(result.mismatchReasons.some((reason) => reason.includes('no albuminuria/proteinuria')))
})

test('ranks stronger text matches ahead of broader studies', () => {
  const strongerTrial = {
    _id: 'trial-iga',
    title: 'Study of Ravulizumab in Immunoglobulin A Nephropathy (IgAN)',
    slug: 'iga-study',
    status: 'recruiting',
    laySummary: 'Study in participants with IgA nephropathy.',
    inclusionCriteria: ['Adults with biopsy-proven IgA nephropathy'],
  }

  const broaderTrial = {
    ...baseTrial,
    _id: 'trial-2',
    title: 'General CKD Registry',
    slug: 'general-ckd-registry',
    status: 'coming_soon',
    laySummary: 'Registry for adults with chronic kidney disease.',
    inclusionCriteria: ['Adults with chronic kidney disease'],
  }

  const ranked = rankTrialMatches([broaderTrial, strongerTrial], {
    ageYears: 29,
    sex: 'female',
    populationTags: ['iga_nephropathy', 'chronic_kidney_disease'],
    diagnosis: 'IgA nephropathy',
    dialysisStatus: 'not_on_dialysis',
    egfr: 29,
  })

  assert.equal(ranked[0]._id, 'trial-iga')
  assert.equal(ranked[0].decision, 'match')
})

// Regression: the ICAN trial inclusion text names alternative eGFR cohorts and uses the
// Unicode ≥ operator. The deterministic matcher previously merged these thresholds into an
// impossible range (≥30 AND 20–29), marked the study unlikely for patients in the main
// cohort, and therefore removed it from the LLM shortlist.
const icanLikeTrial = {
  _id: 'trial-ican',
  title: 'Ravulizumab in IgAN (ICAN)',
  slug: 'ican',
  status: 'recruiting',
  laySummary: 'Phase 3 study of ravulizumab in IgAN at high risk of progression.',
  inclusionCriteria: [
    'Documentation of IgAN diagnosis established on kidney biopsy obtained any time prior to or during the Screening Period for participants with eGFR ≥ 30 mL/min/1.73 m^2.',
    'For participants in the AdKD cohorts, eGFR 20 to 29 mL/min/1.73 m2 a kidney biopsy is required within 6 months prior to Screening or during the Screening Period.',
    'UPCR ≥ 0.75 g/g or UP ≥ 1 g/day calculated from the mean of two 24-hour urine during the Screening Period.',
    'Estimated GFR ≥ 30 mL/min/1.73 m2 at Screening.',
  ],
}

test('keeps an IgAN study with alternative eGFR cohorts eligible for a main-cohort patient', () => {
  const result = matchTrialToPatient(icanLikeTrial, {
    diagnosis: 'IgA nephropathy',
    populationTags: ['iga_nephropathy', 'chronic_kidney_disease'],
    egfr: 40,
    urineProtein: parseUrineProteinProfileFromText('ACR 140 mg/mmol', { defaultUnit: 'mg_per_mmol' }),
  })

  assert.notEqual(result.decision, 'unlikely')
  assert.equal(
    result.mismatchReasons.filter((reason) => reason.toLowerCase().includes('egfr')).length,
    0
  )
  assert.ok(result.matchedReasons.some((reason) => reason.includes('eGFR')))
})

test('keeps an IgAN study eligible for a patient who fits the advanced eGFR cohort', () => {
  const result = matchTrialToPatient(icanLikeTrial, {
    diagnosis: 'IgA nephropathy',
    populationTags: ['iga_nephropathy', 'chronic_kidney_disease'],
    egfr: 22,
    urineProtein: parseUrineProteinProfileFromText('ACR 140 mg/mmol', { defaultUnit: 'mg_per_mmol' }),
  })

  assert.notEqual(result.decision, 'unlikely')
  assert.equal(
    result.mismatchReasons.filter((reason) => reason.toLowerCase().includes('egfr')).length,
    0
  )
})

test('still flags an eGFR mismatch when the patient falls outside every named cohort', () => {
  const result = matchTrialToPatient(icanLikeTrial, {
    diagnosis: 'IgA nephropathy',
    populationTags: ['iga_nephropathy', 'chronic_kidney_disease'],
    egfr: 12,
    urineProtein: parseUrineProteinProfileFromText('ACR 140 mg/mmol', { defaultUnit: 'mg_per_mmol' }),
  })

  assert.equal(result.decision, 'unlikely')
  assert.ok(result.mismatchReasons.some((reason) => reason.toLowerCase().includes('egfr')))
})

test('explicit dialysis requirements distinguish the modality and negative wording', () => {
  for (const [criterion, dialysisStatus] of [
    ['Adults on maintenance hemodialysis', 'peritoneal_dialysis'],
    ['Patients receiving chronic haemodialysis', 'peritoneal_dialysis'],
    ['Receiving peritoneal dialysis for 90 days', 'hemodialysis'],
    ['Adults not on dialysis', 'hemodialysis'],
    ['Not receiving dialysis', 'any_dialysis'],
    ['Receiving any form of dialysis regularly', 'not_on_dialysis'],
  ]) {
    const trial = { title: 'Study', inclusionCriteria: [criterion] }
    assert.equal(matchTrialToPatient(trial, { dialysisStatus }).decision, 'unlikely', criterion)
  }
})

test('alternative groups and unknown dialysis details are kept for review', () => {
  const mixed = { inclusionCriteria: ['Receiving hemodialysis or peritoneal dialysis'] }
  for (const dialysisStatus of ['hemodialysis', 'peritoneal_dialysis']) {
    assert.equal(matchTrialToPatient(mixed, { dialysisStatus }).decision, 'match')
  }
  for (const criterion of ['Any kidney function, including those on dialysis', 'eGFR <25 or receiving dialysis']) {
    const result = matchTrialToPatient({ inclusionCriteria: [criterion] }, { dialysisStatus: 'not_on_dialysis', egfr: 22 })
    assert.notEqual(result.decision, 'unlikely', criterion)
  }
  const trial = { inclusionCriteria: ['On maintenance hemodialysis'] }
  assert.equal(matchTrialToPatient(trial, { dialysisStatus: 'any_dialysis' }).decision, 'possible')
  assert.equal(matchTrialToPatient(trial, { egfr: 25 }).decision, 'possible')
})

test('a general transplant tag cannot turn a candidate into a recipient', () => {
  const result = matchTrialToPatient(
    { title: 'Kidney transplant recipients with rejection' },
    { populationTags: ['kidney_transplant'], transplantStatus: 'transplant_candidate' }
  )
  assert.equal(result.matchedReasons.length, 0)
  assert.notEqual(result.decision, 'match')
})

test('a current HD requirement takes precedence over prior dialysis of any type', () => {
  const trial = { inclusionCriteria: ['Receiving any form of dialysis regularly for 90 days', 'Currently receiving HD in-centre'] }
  assert.equal(matchTrialToPatient(trial, { dialysisStatus: 'peritoneal_dialysis' }).decision, 'unlikely')
  assert.equal(matchTrialToPatient(trial, { dialysisStatus: 'hemodialysis' }).decision, 'match')
})

test('incidental and alternative mentions of hemodialysis are not hard requirements', () => {
  for (const inclusionCriteria of [
    ['For CKD participants: eGFR < 90', 'For patients on maintenance hemodialysis: over three months'],
    ['Adults who have never received hemodialysis'],
    ['eGFR < 25 or on maintenance hemodialysis'],
    ['Participants with a history of hemodialysis'],
  ]) {
    const result = matchTrialToPatient({ inclusionCriteria }, { dialysisStatus: 'not_on_dialysis', egfr: 20 })
    assert.notEqual(result.decision, 'unlikely', inclusionCriteria[0])
  }
})

test('preserves strict eGFR limits and alternatives written on the same line', () => {
  const study = (line) => ({ title: 'Kidney study', inclusionCriteria: [line] })
  for (const [line, egfr] of [
    ['eGFR ≥ 15 to < 45', 45],
    ['eGFR >= 30 and < 60', 63],
    ['eGFR >30', 30],
    ['eGFR <15 mL/min', 15],
  ]) {
    assert.equal(matchTrialToPatient(study(line), { egfr }).decision, 'unlikely', line)
  }
  const alternative = study('eGFR 20-40 or eGFR 61-90')
  assert.notEqual(matchTrialToPatient(alternative, { egfr: 65 }).decision, 'unlikely')
  assert.equal(matchTrialToPatient(alternative, { egfr: 55 }).decision, 'unlikely')
})
