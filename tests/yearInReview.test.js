import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import {
  buildInvestigatorRoster,
  buildNetworkView,
  buildYearInReview,
  buildYearInReviewSummary,
  buildYearsInReview,
  countJournals,
  findRepeatedRecords,
  isConferenceAbstract,
  isSameJournal,
  listYearInReviewYears,
  parseYearInReviewParam,
} from '../lib/yearInReview.js'
import { LETTER_JOURNALS, LETTER_SUBJECTS, buildLetterOpening, buildStorm, pickExamples, resolveLetter, yearInReviewLetter } from '../lib/yearInReviewLetter.js'

// Every record without a PMID that the publication list held on 2026-12-17, with the class
// each was checked to be: [year, DOI, title (cut short unless its ending matters), class].
const RECORDS_WITHOUT_PMID = [
  [2022, '10.1016/j.ekir.2021.11.019', 'Incremental Versus Standard (Full-Dose) Peritoneal Dialysis', 'paper'],
  [2022, '10.1016/j.jclinepi.2021.11.024', 'GRADE concept paper 2: Concepts for judging certainty on the cal', 'paper'],
  [2022, '10.1016/j.tria.2022.100162', 'Electro-anatomical computational cardiology in humans and experi', 'paper'],
  [2022, '10.1056/evide2100027', 'Can Additional Water a Day Keep the Cysts Away, in Patients with', 'paper'],
  [2022, '10.1093/ndt/gfac077.005', 'MO645: Does Sodium Magnetic Resonance Imaging Help for Initiatio', 'abstract'],
  [2022, '10.1503/cmaj.212015-f', 'Méthémoglobinémie chez une femme de 28 ans traitée par dapsone', 'repeat'],
  [2022, '10.1681/asn.20223311s1689a', 'Does Sodium Magnetic Resonance Imaging Help for Initiation of In', 'abstract'],
  [2022, '10.1681/asn.20223311s1729d', 'Sodium-Induced Microcirculatory Dysfunction During Hemodialysis', 'abstract'],
  [2022, '10.1681/asn.20223311s172d', 'Potential Regulator of KIM-1 Mediated Autophagy', 'abstract'],
  [2022, '10.1681/asn.20223311s1754b', 'Next Generation Sequencing to Determine Etiology of Renal Diseas', 'abstract'],
  [2022, '10.1681/asn.20223311s1759c', 'Podocalyxin (PODXL) Nonsense Variant in Patients With Atypical Adult-Onset Focal Segmental Glomerulosclerosis (FSGS)', 'abstract'],
  [2022, '10.3389/fruro.2022.1075711', 'Monogenic causation of pediatric nephrolithiasis', 'paper'],
  [2022, '10.3390/app12031750', 'Atrial Fibrillation and Anterior Cerebral Artery Absence Reduce', 'paper'],
  [2022, '10.3390/app12094281', 'Structure (Epicardial Stenosis) and Function (Microvascular Dysf', 'paper'],
  [2022, '10.3390/kidneydial2040047', 'Choice of the Optimal Dialysate Sodium Concentration', 'paper'],
  [2023, '10.1093/ndt/gfad063c_3815', '#3815 A DEEP LEARNING APPROACH TO PERSONALISED ANTI-HYPERTENSIVE', 'abstract'],
  [2023, '10.1097/ju.0000000000003324.05', 'PD31-05 THE CANADIAN ANATOMIC KIDNEY SCORE: QUANTITATIVE MACROSC', 'abstract'],
  [2023, '10.1097/ju.0000000000003324.12', 'PD31-12 THE CANADIAN ANATOMIC KIDNEY SCORE (CAKS): ASSESSMENT OF', 'abstract'],
  [2023, '10.1212/wnl.0000000000201921', 'Development and internal validation of a clinical risk score to predict incident renal and pulmonary tumors in people with tuberous sclerosis complex (P14-9.008)', 'abstract'],
  [2023, '10.1681/asn.20233411b2c', 'Effect of a Multi-Component Intervention to Improve Patient Acce', 'abstract'],
  [2023, '10.1681/asn.20233411s1118b', 'Role of KIM-1 and TBX1 in AKI to CKD Transition', 'abstract'],
  [2023, '10.1681/asn.20233411s1216b', 'Reclassification of Genetic Diagnoses: Need for Structure in Re-', 'abstract'],
  [2023, '10.1681/asn.20233411s1575a', 'ABCC6 and CKD: The Phenotypic Expansion of Pseudoxanthoma Elasti', 'abstract'],
  [2023, '10.1681/asn.20233411s1575b', 'Utility of a Renal Genetics Clinic: A Canadian Prospective Cohor', 'abstract'],
  [2023, '10.1681/asn.20233411s1667b', 'Long-Term Outcomes in Persons with Stage 3 CKD Recruited from Pr', 'abstract'],
  [2023, '10.1681/asn.20233411s169c', 'Discrepancy Between eGFR Cystatin C and eGFR Creatinine in Recen', 'abstract'],
  [2023, '10.1681/asn.20233411s1876a', 'Kidney Sodium MRI: Extending the Concept of Residual Kidney Func', 'abstract'],
  [2023, '10.1681/asn.20233411s1903b', 'Does Final Peritoneal Dialysis Catheter Tip Position Predict Ear', 'abstract'],
  [2023, '10.1681/asn.20233411s1913b', 'Peritoneal Dialysis Patients Exhibit Quantifiable Neurocognitive', 'abstract'],
  [2023, '10.1681/asn.20233411s1936a', 'An Updated Analysis of the Irish Kidney Gene Project Registry', 'abstract'],
  [2024, '10.1002/wmh3.645', 'A qualitative case study of health system barriers and facilitat', 'paper'],
  [2024, '10.1016/j.gimo.2024.101021', 'O28: The utility of genetic testing in adults with chronic kidne', 'abstract'],
  [2024, '10.1016/j.gimo.2024.101440', 'P541: Development of a provincial genetics program in Ontario', 'abstract'],
  [2024, '10.1093/ndt/gfae069.1515', '#443 LEVIL evaluates the impact of HDx on HR-QoL and symptoms, i', 'abstract'],
  [2024, '10.1093/ndt/gfae069.434', 'Subgroup and secondary endpoint evaluation of a phase 2 randomiz', 'abstract'],
  [2024, '10.1093/ndt/gfae069.627', '#1321 Long term outcomes in people with fluctuating criteria for', 'abstract'],
  [2024, '10.1093/ndt/gfae069.755', '#536 Dedicated patient optimization program delivers effective c', 'abstract'],
  [2024, '10.1093/ndt/gfae069.913', '#2879 Residual kidney function is more than urinary output alone', 'abstract'],
  [2024, '10.1681/asn.20244arm49j3', 'Dedicated Patient Optimization Program Improves Lives of Vulnera', 'abstract'],
  [2024, '10.1681/asn.20246r4yry1n', 'Prepivotal Study Exploring Safety, Efficacy, and Usability of th', 'abstract'],
  [2024, '10.1681/asn.2024b5q5c088', 'Examining Ultrafiltration Variance across Two Peritoneal Dialysi', 'abstract'],
  [2024, '10.1681/asn.2024efc3cfz1', 'DNase-1 Exerts Protective Effects after Severe Kidney Ischemia-R', 'abstract'],
  [2024, '10.1681/asn.2024gh96zxpf', 'Dynamic Patient-Reported Outcome Measures Evaluate Durability of', 'abstract'],
  [2024, '10.1681/asn.2024htbkfm4a', 'Validation of Artificial Intelligence (AI)-Based Kidney Disease', 'abstract'],
  [2024, '10.1681/asn.2024pc2f35jv', 'Initial Feasibility Pilot Study of Interdialytic Peritoneal Ultrafiltration to Manage Volume Status in Patients on Hemodialysis (iPUF-HD)', 'abstract'],
  [2024, '10.1681/asn.2024r76pk0r1', 'Efficacy and Safety of Ravulizumab in IgAN: Week 50 Results from', 'abstract'],
  [2024, '10.1681/asn.2024rp0qedy0', 'Quantification of Muscle Wasting in CKD by Texture Analysis on 1', 'abstract'],
  [2024, '10.1681/asn.2024tfptggm0', 'Expansion of Visceral Adipose Tissue over 12 Months Is Associate', 'abstract'],
  [2024, '10.1681/asn.2024tgkkdppv', 'Exome Sequencing in Patients with Loin Pain Hematuria Syndrome', 'abstract'],
  [2024, '10.1681/asn.2024tkggvkkv', 'Initial Evaluation of Sodium-Free Intraperitoneal 30% Icodextrin', 'abstract'],
  [2024, '10.1681/asn.2024vc95mv1e', 'Intradialytic Microvascular Tissue Perfusion Is Affected by Dial', 'abstract'],
  [2024, '10.23889/ijpds.v9i5.2495', 'Linking trial data to ICES: incorporating a prompt in a research', 'abstract'],
  [2024, '10.23889/ijpds.v9i5.2734', 'Prevalence and characteristics of people with a high body mass i', 'abstract'],
  [2025, '10.1002/adhm.202570035', 'Cellular Alignment and Matrix Stiffening Induced Changes in Human Induced Pluripotent Stem Cell Derived Cardiomyocytes (Adv. Healthcare Mater. 6/2025)', 'repeat'],
  [2025, '10.1093/ndt/gfaf116.0616', '#1328 Novel tidal, steady-concentration sorbent-based PD (viva k', 'abstract'],
  [2025, '10.1681/asn.202519qp91z4', 'Markov Multistate Modeling of Longitudinal Kidney Replacement Th', 'abstract'],
  [2025, '10.1681/asn.2025d59f348f', 'Evaluating Real-World Data of CRRT Dose Prescription: Results fr', 'abstract'],
  [2025, '10.1681/asn.2025dmph52z2', 'Novel Patient-Centric Automated Peritoneal Dialysis (APD) Cycler', 'abstract'],
  [2025, '10.1681/asn.2025ksq026mv', 'Proof-of-Concept Study of Point-of-Care, On-Demand Dialysate Gen', 'abstract'],
  [2025, '10.1681/asn.2025pdej0qvx', 'Protection Against Incidences of Serious Cardiovascular Events Study with Daily Fish Oil Supplementation in Patients on Dialysis (PISCES)', 'abstract'],
  [2025, '10.1681/asn.2025re6x6kqf', 'Real-World Validation and Optimization of CKD Progression Predic', 'abstract'],
  [2025, '10.1681/asn.2025yr2tjx61', 'Exploring Urea Clearance Measurement in a Wearable Sorbent-Based', 'abstract'],
  [2026, '10.1016/j.ekir.2026.103924', 'WCN26-7789 PIK3R4 Interacts with KIM-1 and Regulates Cell Fate i', 'abstract'],
  [2026, '10.1016/j.ekir.2026.105096', 'WCN26-3192 EXOME SEQUENCING IN PATIENTS WITH LOIN PAIN HEMATURIA', 'abstract'],
  [2026, '10.1016/j.ekir.2026.105097', 'WCN26-3193 WHOLE EXOME SEQUENCING TO EXPLAIN PAIN IN PATIENTS WI', 'abstract'],
  [2026, '10.1016/j.ekir.2026.106509', 'WCN26-6966 EFFECT OF A 12-WEEK INTRADIALYTIC CYCLING INTERVENTION ON HEMODIALYSIS-INDUCED MYOCARDIAL STUNNING: A MULTI-CENTRE RANDOMIZED CONTROLLED TRIAL (TICKERS_HD)', 'abstract'],
  [2026, '10.1016/j.kintcr.2026.100157', 'Chronic Parvovirus B19-associated Pure Red Cell Aplasia Followin', 'paper'],
  [2026, '10.1016/j.ssmqr.2026.100712', 'Living kidney donor program patients’ perceptions of genetic tes', 'paper'],
  [2026, '10.1016/j.tpr.2026.100200', 'Assessing the specificity of the virtual cross-match in kidney t', 'paper'],
  [2026, '10.1016/j.xkme.2026.101608', 'Explainable Artificial Intelligence (XAI) for Predicting Advance', 'paper'],
  [2026, '10.1093/ckj/sfag431', 'Healthcare utilization and cost in subjects with autosomal domin', 'paper'],
  [2026, '10.1097/01.tp.0001250036.52249.c2', '280.2: It’s about time: A target trial emulation of preemptive v', 'abstract'],
  [2026, '10.1136/bmjsurg-2026-000011', 'Outcome selection in clinical trials of pharmacologic haemostati', 'paper'],
  [2026, '10.1177/20543581261517550', 'A Randomized Exercise Feasibility Trial for Patients With Kidney', 'paper'],
  [2026, '10.1186/s12882-026-05590-w', 'Central 22q11.2 deletion in an adult with CAKUT, resistant hyper', 'paper'],
  [2026, '10.15173/mumj.v22i2.4166', 'Performance of large language models on screening titles and abs', 'paper'],
  [2026, '10.1681/asn.20261wnd8gyw', 'Evaluating Multicenter CRRT Dose Delivery: Results from the CRRT', 'abstract'],
  [2026, '10.1681/asn.20265xd43wqr', 'Use, Administration, and Interpretation of Patient-Reported Outc', 'abstract'],
  [2026, '10.1681/asn.202694kkm8wf', 'Real-World Variability in Peritoneal Dialysis (PD) Dialysate Ord', 'abstract'],
  [2026, '10.1681/asn.20269apf1b93', 'Microbiological and Endotoxin Evaluation of a Point-of-Care Peri', 'abstract'],
  [2026, '10.1681/asn.2026ehrmagwj', 'Large Language Model-Assisted Patient Prescreening for Nephrolog', 'abstract'],
  [2026, '10.1681/asn.2026hnrt7zm7', 'CANWIN 2026: Building an Infrastructure for Canadian Women in Ne', 'abstract'],
  [2026, '10.1681/asn.2026mphmp3yr', 'Exploration of Symptom Burden During a Wearable Peritoneal Dialy', 'abstract'],
  [2026, '10.1681/asn.2026n5vfmx34', 'Feasibility of Creating a Homogeneous Peritoneal Dialysis (PD) S', 'abstract'],
  [2026, '10.1681/asn.2026p03mdg2v', 'Long-Term Major Adverse Kidney Events After High-Risk Cardiac Su', 'abstract'],
  [2026, '10.1681/asn.2026rnpqqjxm', 'Large Language Model-Assisted Screening in a Systematic Review o', 'abstract'],
  [2026, '10.1681/asn.2026v97hv69e', 'Pregnancy Outcomes After Living Kidney Donation', 'abstract'],
]

// The papers that two of those records repeat. Both have a PMID.
const REPEATED_ORIGINALS = [
  { year: 2022, pmid: '35940623', doi: '10.1503/cmaj.212015', title: 'Methemoglobinemia in a 28-year-old woman treated with dapsone.' },
  { year: 2024, pmid: '39468891', doi: '10.1002/adhm.202402228', title: 'Cellular Alignment and Matrix Stiffening Induced Changes in Human Induced Pluripotent Stem Cell Derived Cardiomyocytes' },
]

test('records PubMed does not index are sorted into papers, conference abstracts and repeats', () => {
  const records = RECORDS_WITHOUT_PMID.map(([year, doi, title]) => ({ year, doi, title }))
  const repeats = findRepeatedRecords([...REPEATED_ORIGINALS, ...records])
  const classOf = (record) => (repeats.has(record) ? 'repeat' : isConferenceAbstract(record) ? 'abstract' : 'paper')
  records.forEach((record, index) => {
    assert.equal(classOf(record), RECORDS_WITHOUT_PMID[index][3], `${record.doi} ${record.title}`)
  })
  const perYear = (wanted) => [2022, 2023, 2024, 2025, 2026]
    .map((year) => RECORDS_WITHOUT_PMID.filter((row) => row[0] === year && row[3] === wanted).length)
  assert.deepEqual(perYear('abstract'), [6, 15, 22, 8, 16])
  assert.deepEqual(perYear('repeat'), [1, 0, 0, 1, 0])
})

test('a record is a repeat only when the paper it repeats is in the list', () => {
  const translation = { doi: '10.1503/cmaj.212015-f', title: 'Méthémoglobinémie chez une femme de 28 ans traitée par dapsone' }
  const cover = { doi: '10.1002/adhm.202570035', title: `${REPEATED_ORIGINALS[1].title} (Adv. Healthcare Mater. 6/2025)` }
  assert.equal(findRepeatedRecords([translation, cover]).size, 0)
  assert.deepEqual([...findRepeatedRecords([...REPEATED_ORIGINALS, translation, cover])], [translation, cover])
  // Two indexed papers can share a title, and a short shared title proves nothing.
  const reply = { pmid: '1', doi: '10.1000/a', title: 'Reply' }
  assert.equal(findRepeatedRecords([reply, { pmid: '2', doi: '10.1000/b', title: 'Reply' }, { doi: '10.1000/c', title: 'Reply' }]).size, 0)
  // A conference abstract with the title of the later paper stays an abstract.
  const abstract = { doi: '10.1681/asn.2024pc2f35jv', title: REPEATED_ORIGINALS[1].title }
  assert.equal(findRepeatedRecords([...REPEATED_ORIGINALS, abstract]).size, 0)
  assert.equal(isConferenceAbstract(abstract), true)
})

test('a record PubMed indexes is always a paper', () => {
  // A journal article in the same journal as the Kidney Week supplements.
  assert.equal(isConferenceAbstract({ pmid: '35217582', doi: '10.1681/asn.2021121642', title: 'An article' }), false)
  assert.equal(isConferenceAbstract({ doi: '10.1681/asn.2022010050', title: 'An article not yet indexed' }), false)
  assert.equal(isConferenceAbstract({ doi: '10.1681/ASN.0000000579', title: 'An article not yet indexed' }), false)
  assert.equal(isConferenceAbstract({ doi: '10.1093/ndt/gfac191', title: 'An article not yet indexed' }), false)
  assert.equal(isConferenceAbstract({ pmid: '1', doi: '10.1016/j.ekir.2026.105097', title: 'WCN26-3193 AN ABSTRACT' }), false)
  assert.equal(isConferenceAbstract({ title: 'COVID-19 vaccination in dialysis' }), false)
  assert.equal(isConferenceAbstract({ title: 'SGLT2 inhibitors: a review' }), false)
  assert.equal(isConferenceAbstract({}), false)
})

test('an abbreviated and a full journal name count as one journal', () => {
  const same = [
    ['J Am Soc Nephrol', 'Journal of the American Society of Nephrology'],
    ['Can J Kidney Health Dis', 'Canadian Journal of Kidney Health and Disease'],
    ['Kidney Int Rep', 'Kidney International Reports'],
    ['Nephrol Dial Transplant', 'Nephrology Dialysis Transplantation'],
    ['J Clin Endocrinol Metab', 'The Journal of Clinical Endocrinology & Metabolism'],
    ['Genet Med Open', 'Genetics in Medicine Open'],
    ['Genes (Basel)', 'Genes'],
    ['Lancet', 'The Lancet'],
  ]
  for (const [a, b] of same) assert.ok(isSameJournal(a, b), `${a} / ${b}`)
  const different = [
    ['Kidney Int', 'Kidney Int Rep'],
    ['Kidney International Reports', 'Kidney International Case Reports'],
    ['J Am Soc Nephrol', 'Clin J Am Soc Nephrol'],
    ['JAMA', 'JAMA Netw Open'],
    ['BMJ', 'BMJ Open'],
    ['Transplantation', 'Transplantation Reports'],
    ['Kidney', 'Kidney360'],
    ['Kidney Med', 'Kidney Int'],
    ['', ''],
  ]
  for (const [a, b] of different) assert.ok(!isSameJournal(a, b), `${a} / ${b}`)
  assert.equal(countJournals(['J Am Soc Nephrol', 'Journal of the American Society of Nephrology', 'JAMA', '', null, 'JAMA']), 2)
})

test('the newest three finished years have a page, and the current year from December', () => {
  const at = (iso) => ({ sinceYear: 2022, now: new Date(iso) })
  assert.deepEqual(listYearInReviewYears(at('2026-12-17T12:00:00Z')), [2026, 2025, 2024])
  assert.deepEqual(listYearInReviewYears(at('2026-11-30T12:00:00Z')), [2025, 2024, 2023])
  assert.deepEqual(listYearInReviewYears(at('2027-01-02T12:00:00Z')), [2026, 2025, 2024])
  // No page reaches back before the first year of the publication list.
  assert.deepEqual(listYearInReviewYears(at('2023-12-05T12:00:00Z')), [2023, 2022])
  assert.deepEqual(listYearInReviewYears({ now: new Date('2026-12-17T12:00:00Z') }), [])
  assert.equal(parseYearInReviewParam('2026', at('2026-12-17T12:00:00Z')), 2026)
  assert.equal(parseYearInReviewParam('2026', at('2026-06-01T12:00:00Z')), null)
  assert.equal(parseYearInReviewParam('2023', at('2026-12-17T12:00:00Z')), null)
  assert.equal(parseYearInReviewParam('2026abc', at('2026-12-17T12:00:00Z')), null)
  assert.equal(parseYearInReviewParam(undefined, at('2026-12-17T12:00:00Z')), null)
})

const VH = { _id: 'site-vh', name: 'Victoria Hospital' }
const UH = { _id: 'site-uh', name: 'University Hospital' }
const RESEARCHERS = [
  { _id: 'a', name: 'Ada Able', slug: 'ada-able', category: 'clinical', site: VH },
  { _id: 'b', name: 'Ben Baker', slug: { current: 'ben-baker' }, category: 'clinical', site: UH },
  { _id: 'c', name: 'Cy Cole', slug: 'cy-cole', category: 'phd' },
  { _id: 'd', name: 'Di Dunn', slug: 'di-dunn', category: 'clinical', site: VH },
  { _id: 'e', name: 'Eve Able', slug: 'eve-able', category: 'clinical' },
  { _id: 's', name: 'Sam Staff', slug: 'sam-staff', category: 'staff' },
]

function paper(id, year, team, extra = {}) {
  return { pmid: String(id), doi: `10.1000/p${id}`, title: `Paper ${id}.`, journal: 'Kidney Int', year, topics: [], ...extra, team }
}

function review(year, papers, options = {}) {
  const provenance = {}
  const publications = papers.map(({ team, ...publication }) => {
    provenance[`doi:${publication.doi}`] = team
    return publication
  })
  return buildYearInReview({ year, publications, provenance, researchers: RESEARCHERS, sinceYear: 2022, ...options })
}

test('the roster groups investigators by primary site and leaves research staff out', () => {
  const { investigators, groups } = buildInvestigatorRoster(RESEARCHERS)
  assert.deepEqual(groups.map((group) => group.label), ['University Hospital', 'Victoria Hospital', 'Clinical investigators', 'PhD scientists'])
  assert.deepEqual(groups.map((group) => group.color), ['#257de0', '#f47230', '#8a8a8a', '#00b894'])
  assert.deepEqual(investigators.map((investigator) => investigator.id), ['b', 'a', 'd', 'e', 'c'])
  assert.equal(investigators.find((investigator) => investigator.id === 'b').slug, 'ben-baker')
  // Two investigators share a surname, so both keep their full name as the short label.
  assert.deepEqual(investigators.map((investigator) => investigator.shortName), ['Baker', 'Ada Able', 'Dunn', 'Eve Able', 'Cole'])
})

test('pairs, shared papers and crossings are counted from provenance on papers only', () => {
  const result = review(2025, [
    paper(1, 2025, ['a', 'b', 'c'], { topics: ['Hemodialysis', 'Health Systems'], studyDesign: ['Observational Study'], laySummary: 'Summary one.' }),
    paper(2, 2025, ['a', 'd'], { topics: ['Hemodialysis'], journal: 'Kidney International' }),
    paper(3, 2025, ['a', 'b'], { topics: ['Hemodialysis'], journal: 'JAMA', methodologicalFocus: ['Administrative Data'] }),
    paper(4, 2025, ['c'], { topics: ['Drug Safety'] }),
    paper(5, 2025, ['s'], { topics: ['Education'] }),
    // An abstract shared by two investigators adds to the abstract count and nothing else.
    { doi: '10.1681/asn.2025pdej0qvx', title: 'An abstract', journal: 'Journal of the American Society of Nephrology', year: 2025, topics: ['Hemodialysis'], team: ['d', 'c'] },
    // A French edition of paper 2 is neither a paper nor an abstract, and adds no pair.
    { doi: '10.1000/p2-f', title: 'Article 2', journal: 'Kidney International', year: 2025, topics: ['Hemodialysis'], team: ['a', 'c'] },
    paper(6, 2024, ['a', 'b'], { topics: ['Hemodialysis'] }),
    paper(7, 2024, ['e'], { topics: ['Hemodialysis', 'Obesity'], journal: 'BMJ' }),
  ])

  assert.deepEqual(result.totals, {
    papers: 5,
    abstracts: 1,
    repeated: 1,
    journals: 2,
    sharedPapers: 3,
    threeOrMore: 1,
    crossSitePapers: 2,
    clinicianScientistPapers: 1,
  })
  assert.deepEqual(result.previous, { year: 2024, papers: 2, journals: 2, sharedPapers: 1 })
  assert.deepEqual(result.pairs, [
    { a: 'b', b: 'a', count: 2 },
    { a: 'b', b: 'c', count: 1 },
    { a: 'a', b: 'd', count: 1 },
    { a: 'a', b: 'c', count: 1 },
  ])
  // Eve published nothing in 2025 and the staff member is never counted.
  assert.deepEqual(result.investigators.map((investigator) => investigator.id), ['b', 'a', 'd', 'c'])
  assert.equal(result.rosterSize, 5)
  assert.equal(result.possiblePairs, 6)
  assert.equal(result.investigatorsWithPartner, 4)
  assert.deepEqual(result.topics, [
    { name: 'Hemodialysis', count: 3, previousCount: 2, investigators: 4 },
    { name: 'Drug Safety', count: 1, previousCount: 0, investigators: 1 },
    { name: 'Education', count: 1, previousCount: 0, investigators: 0 },
    { name: 'Health Systems', count: 1, previousCount: 0, investigators: 3 },
  ])
  assert.deepEqual(result.designs, [{ name: 'Observational Study', count: 1 }])
  assert.deepEqual(result.methods, [{ name: 'Administrative Data', count: 1 }])
  assert.equal(result.featuredTotal, 1)
  assert.deepEqual(result.featured, [{
    title: 'Paper 1',
    journal: 'Kidney Int',
    href: 'https://pubmed.ncbi.nlm.nih.gov/1/',
    laySummary: 'Summary one.',
    investigators: [{ name: 'Ben Baker', slug: 'ben-baker' }, { name: 'Ada Able', slug: 'ada-able' }, { name: 'Cy Cole', slug: 'cy-cole' }],
  }])
})

test('the first year of the list has nothing to compare with', () => {
  const result = review(2022, [paper(1, 2022, ['a'], { topics: ['Hemodialysis'] })])
  assert.equal(result.previous, null)
  assert.equal(result.topics[0].previousCount, null)
  assert.equal(result.possiblePairs, 0)
  assert.deepEqual(result.pairs, [])
})

test('the opening sentences state the counts and no trend', () => {
  const some = review(2025, [
    paper(1, 2025, ['a', 'b'], { topics: ['Hemodialysis'] }),
    paper(2, 2025, ['c'], { topics: ['Hemodialysis', 'Drug Safety'], journal: 'JAMA' }),
  ])
  assert.equal(
    buildYearInReviewSummary(some),
    'In 2025, 3 of the 5 investigators on this site published 2 papers in 2 journals. ' +
    'The most common topics were Hemodialysis (2 papers) and Drug Safety (1). ' +
    'One paper carried the names of two or more of these investigators.'
  )
  const all = review(2026, [
    paper(1, 2026, ['a', 'b', 'c', 'd', 'e'], { topics: ['Hemodialysis', 'Drug Safety'] }),
    paper(2, 2026, ['a', 'b']),
    { doi: '10.1681/asn.2026hnrt7zm7', title: 'An abstract', year: 2026, team: ['a'] },
  ])
  assert.equal(
    buildYearInReviewSummary(all, { inProgress: true }),
    'So far in 2026, the 5 investigators on this site published 2 papers in 1 journal and presented 1 conference abstract. ' +
    'The most common topics were Drug Safety and Hemodialysis, at 1 paper each. ' +
    '2 papers carried the names of two or more of these investigators.'
  )
  assert.equal(buildYearInReviewSummary(review(2026, [])), '')
})

function span(fromYear, toYear, papers) {
  const provenance = {}
  const publications = papers.map(({ team, ...publication }) => {
    provenance[`doi:${publication.doi}`] = team
    return publication
  })
  const source = { publications, provenance, researchers: RESEARCHERS }
  return { source, result: buildYearsInReview({ fromYear, toYear, ...source }) }
}

const SPAN_PAPERS = [
  paper(1, 2024, ['a', 'b']),
  paper(2, 2025, ['a', 'b', 'c'], { journal: 'JAMA' }),
  paper(3, 2026, ['a', 'b']),
  paper(4, 2026, ['a', 'd'], { journal: 'Kidney International' }),
  paper(5, 2026, ['e']),
  // Outside the span, so it adds no paper and no pair.
  paper(6, 2023, ['c', 'd']),
  { doi: '10.1681/asn.2025pdej0qvx', title: 'An abstract', journal: 'Journal of the American Society of Nephrology', year: 2025, team: ['d', 'c'] },
]

test('several years are counted together by the rules of one year', () => {
  const { result } = span(2024, 2026, SPAN_PAPERS)
  assert.deepEqual(result.years, [{ year: 2024, papers: 1 }, { year: 2025, papers: 1 }, { year: 2026, papers: 3 }])
  assert.deepEqual(result.totals, {
    papers: 5,
    abstracts: 1,
    repeated: 0,
    journals: 2,
    sharedPapers: 4,
    threeOrMore: 1,
    crossSitePapers: 3,
    clinicianScientistPapers: 1,
  })
  assert.deepEqual(result.pairs, [
    { a: 'b', b: 'a', count: 3 },
    { a: 'b', b: 'c', count: 1 },
    { a: 'a', b: 'd', count: 1 },
    { a: 'a', b: 'c', count: 1 },
  ])
  assert.deepEqual(result.investigators.map((investigator) => investigator.id), ['b', 'a', 'd', 'e', 'c'])
  assert.equal(result.possiblePairs, 10)
  assert.equal(result.investigatorsWithPartner, 4)
  // Eve wrote alone, so the fewest co-authors any investigator has is none.
  assert.equal(result.fewestPartners, 0)
  // Only Ada and Ben shared a paper in each of the three years.
  assert.equal(result.steadyPairs, 1)
  // Nobody reaches Eve by going from co-author to co-author.
  assert.equal(result.farthest, null)
  const withoutEve = span(2024, 2026, SPAN_PAPERS.filter((entry) => entry.pmid !== '5')).result
  assert.equal(withoutEve.fewestPartners, 1)
  // Ben and Cy each reach Di through Ada.
  assert.equal(withoutEve.farthest, 2)
  assert.equal(withoutEve.papers.length, 4)
})

test('the chart is given nodes in roster order, index pairs, and the groups in use', () => {
  const view = buildNetworkView(span(2024, 2026, SPAN_PAPERS.filter((entry) => entry.pmid !== '5')).result)
  assert.deepEqual(view.nodes.map((node) => [node.shortName, node.slug, node.color]), [
    ['Baker', 'ben-baker', '#257de0'],
    ['Ada Able', 'ada-able', '#f47230'],
    ['Dunn', 'di-dunn', '#f47230'],
    ['Cole', 'cy-cole', '#00b894'],
  ])
  assert.deepEqual(view.links, [[0, 1, 3], [0, 3, 1], [1, 2, 1], [1, 3, 1]])
  // Eve is the only investigator without a site and is not on a paper here.
  assert.deepEqual(view.groups.map((group) => group.label), ['University Hospital', 'Victoria Hospital', 'PhD scientists'])
})

test('the letter opens with the counts, in the voice of the investigators', () => {
  assert.deepEqual(buildLetterOpening(span(2024, 2026, SPAN_PAPERS).result), [
    'From 2024 to 2026, the 5 of us published 5 papers in 2 journals.',
    'Two or more of us were on 4 of our 5 papers. ' +
    'Of the 10 possible pairs, 4 shared at least one paper, and 1 shared one every year.',
  ])
  assert.deepEqual(buildLetterOpening(span(2026, 2026, SPAN_PAPERS.filter((entry) => entry.pmid !== '5')).result), [
    'In 2026, 3 of the 5 of us published 2 papers in 1 journal.',
    'Two or more of us were on 2 of our 2 papers. ' +
    'Of the 3 possible pairs, 2 shared at least one paper. ' +
    'Each of us shared a paper with at least one of the others. ' +
    'Any two of us who have not written together have both written with someone else here.',
  ])
  assert.deepEqual(buildLetterOpening(span(2024, 2026, []).result), [])
})

test('the opening says how often a paper came out when that is every few days', () => {
  const review = {
    fromYear: 2024,
    toYear: 2026,
    totals: { papers: 274, journals: 113, sharedPapers: 0 },
    investigators: Array(15).fill({}),
    rosterSize: 15,
    pairs: [],
  }
  assert.deepEqual(buildLetterOpening(review), [
    'From 2024 to 2026, the 15 of us published 274 papers in 113 journals. That is about one every four days.',
  ])
  // About one a day, or less than one in ten days, is not worth the sentence.
  for (const papers of [1000, 60]) {
    assert.doesNotMatch(buildLetterOpening({ ...review, totals: { ...review.totals, papers } })[0], /every/)
  }
})

test('citations become numbers in reading order, and a paper keeps the number it was given first', () => {
  const { source } = span(2024, 2026, SPAN_PAPERS)
  const letter = {
    sections: [
      {
        id: 'story',
        heading: 'A story',
        // 999 is not on the publication list.
        paragraphs: ['First.[[10.1000/P4]] Second.[[2 10.1000/p4]] Third.[[999]] End.'],
        lists: [
          { heading: 'Worked', findings: [{ topic: 'A finding', text: 'Found.[[1]]', led: 'ada-able', authors: ['ben-baker', 'cy-cole', 'left-the-roster'] }] },
          { findings: [{ topic: 'Another', text: 'Also.[[3]]', investigators: ['di-dunn'] }] },
        ],
      },
      { id: 'news', heading: 'News', people: [{ slug: 'cy-cole', text: 'wrote.[[2]]' }, { slug: 'left-the-roster', text: 'wrote.' }] },
    ],
    closing: ['Goodbye.[[5]]'],
  }
  const { sections: [story, news], closing, references } = resolveLetter(letter, source)
  const numbers = (pieces) => pieces.map((piece) => piece.text ?? piece.references.map((reference) => reference.number))

  assert.deepEqual(numbers(story.paragraphs[0]), ['First.', [1], ' Second.', [1, 2], ' Third.', ' End.'])
  assert.deepEqual(story.lists.map(({ heading, findings }) => [heading, findings[0].topic, numbers(findings[0].text), findings[0].papers.length]), [
    ['Worked', 'A finding', ['Found.', [3]], 1],
    ['', 'Another', ['Also.', [4]], 1],
  ])
  // Each finding says who of us was on its paper, and in what part.
  assert.deepEqual(story.lists.map(({ findings }) => [findings[0].credit, findings[0].team.map((person) => person.slug)]), [
    ['Led by Ada Able, with Ben Baker and Cy Cole', ['ada-able', 'ben-baker', 'cy-cole']],
    ['Di Dunn, investigator', ['di-dunn']],
  ])
  assert.deepEqual(story.papers.map((reference) => reference.number), [1, 2, 3, 4])
  assert.deepEqual(news.people.map((person) => [person.name, numbers(person.text)]), [['Cy Cole', ['wrote.', [2]]]])
  assert.deepEqual(numbers(closing[0]), ['Goodbye.', [5]])

  // The faces beside a story are the investigators on its papers. The news lists everyone itself.
  assert.deepEqual(story.team.map((person) => person.name), ['Ada Able', 'Ben Baker', 'Cy Cole', 'Di Dunn'])
  assert.deepEqual(news.team, [])

  assert.deepEqual(references.map((reference) => [reference.number, reference.title]), [
    [1, 'Paper 4'], [2, 'Paper 2'], [3, 'Paper 1'], [4, 'Paper 3'], [5, 'Paper 5'],
  ])
  assert.deepEqual(references[0], {
    number: 1,
    id: 'doi:10.1000/p4',
    title: 'Paper 4',
    journal: 'Kidney International',
    journalName: 'Kidney International',
    year: 2026,
    href: 'https://pubmed.ncbi.nlm.nih.gov/4/',
    investigators: [{ name: 'Ada Able', slug: 'ada-able' }, { name: 'Di Dunn', slug: 'di-dunn' }],
  })
})

test('the letter follows the rules for its copy', () => {
  const letter = yearInReviewLetter
  assert.ok(letter.fromYear <= letter.toYear)
  assert.equal(new Set(letter.sections.map((section) => section.id)).size, letter.sections.length)
  for (const example of letter.examples) assert.match(example, /^doi:10\.\d{4,}\//)
  assert.ok(existsSync(new URL(`../public${letter.shareImage}`, import.meta.url)), 'the share image is missing')

  const people = letter.sections.flatMap((section) => section.people || [])
  const copy = [
    letter.name, letter.title, letter.subtitle, letter.greeting, letter.intro, letter.signOff, ...letter.closing,
    ...letter.sections.flatMap((section) => [
      section.heading,
      ...(section.paragraphs || []),
      ...(section.lists || []).flatMap(({ heading, findings }) => [...(heading ? [heading] : []), ...findings.flatMap(({ topic, text }) => [topic, text])]),
      ...(section.note ? [section.note] : []),
    ]),
    ...LETTER_SUBJECTS.flatMap((subject) => [subject.label, subject.shape]),
    ...people.map((person) => person.text),
  ]
  for (const text of copy) {
    assert.ok(String(text).trim(), 'empty copy')
    assert.doesNotMatch(text, /[\u2013\u2014]/, `dash in: ${text}`)
    // The letter is from us, so it says "we" and "us".
    assert.doesNotMatch(text, /\byou(?:rs?|rselves)?\b/i, `"you" in: ${text}`)
    assert.doesNotMatch(
      text,
      /\b\w+n[’']t\b|\b\w+[’'](?:re|ve|ll|m)\b|\b(?:it|that|there|here|what|who|let)[’']s\b/i,
      `contraction in: ${text}`
    )
    // A citation is one or more PMIDs or DOIs, straight after the sentence it supports.
    for (const [marker, inside] of text.matchAll(/\s*\[\[?([^\]]*)\]\]?/g)) {
      assert.match(marker, /^\[\[.+\]\]$/, `malformed citation in: ${text}`)
      for (const identifier of inside.split(' ')) assert.match(identifier, /^(?:\d{7,8}|10\.\d{4,}\/\S+)$/, identifier)
    }
  }

  // Everyone is in the news once, by surname, with a paper to show for it and no pronoun.
  const surnames = people.map(({ slug }) => slug.split('-').pop())
  assert.equal(new Set(surnames).size, people.length)
  assert.deepEqual(surnames, [...surnames].sort())
  for (const { slug, text } of people) {
    assert.match(text, /\[\[/, slug)
    assert.doesNotMatch(text, /\b(?:he|she|him|his|her|hers)\b/i, slug)
  }
  // A misspelled name in a finding would drop the person without an error.
  const findings = letter.sections.flatMap((section) => section.lists || []).flatMap((list) => list.findings)
  for (const { topic, led, authors = [], investigators = [] } of findings) {
    const named = [...(led ? [led] : []), ...authors, ...investigators]
    assert.ok(named.length, topic)
    for (const slug of named) assert.ok(people.some((person) => person.slug === slug), `${topic}: ${slug}`)
  }
})

test('the storm holds every paper of the span, oldest first, with its people by surname', () => {
  const dated = SPAN_PAPERS.map((entry, index) => ({
    ...entry,
    title: index === 0 ? 'Two words' : `${entry.title} has a longer title`,
    publishedAt: `${entry.year}-0${index + 1}-15T00:00:00Z`,
    topics: index === 1 ? ['Hemodialysis', 'Drug Safety'] : [],
  }))
  const storm = buildStorm(span(2024, 2026, dated).result)
  assert.deepEqual(storm.people.map((person) => person.shortName), ['Ada Able', 'Baker', 'Cole', 'Dunn', 'Eve Able'])
  assert.deepEqual(storm.papers.map((paper) => [paper.year, paper.month, paper.team]), [
    [2024, 1, [0, 1]], [2025, 2, [0, 1, 2]], [2026, 3, [0, 1]], [2026, 4, [0, 3]], [2026, 5, [4]],
  ])
  // A paper goes under the first subject that fits, and the last one takes the rest.
  const medicines = LETTER_SUBJECTS.findIndex((subject) => subject.label === 'Drug safety and dosing')
  assert.equal(storm.papers[1].subject, medicines)
  assert.equal(storm.papers[0].subject, LETTER_SUBJECTS.length - 1)
  assert.equal(storm.subjects.reduce((sum, subject) => sum + subject.count, 0), storm.papers.length)

  // Each paper knows its journal, whichever way the list writes the name.
  const shelf = (name) => LETTER_JOURNALS.findIndex((journal) => journal.name === name)
  assert.deepEqual(storm.papers.map((paper) => paper.shelf), ['Kidney International', 'JAMA', 'Kidney International', 'Kidney International', 'Kidney International'].map(shelf))
  assert.deepEqual(storm.journals.filter(({ count }) => count > 0), [
    { name: 'JAMA', lead: true, count: 1 },
    { name: 'Kidney International', lead: false, count: 4 },
  ])

  // The examples say how many of us wrote a paper and which branches stand for us.
  const [three, one, ...rest] = pickExamples(storm, ['doi:10.1000/p2', 'doi:10.1000/not-listed', 'doi:10.1000/p5'])
  assert.deepEqual(rest, [])
  assert.deepEqual([three.us, three.branches.length, three.journal, three.tip], ['Three of us', 3, 'JAMA', 'A tablet at the tips: drug safety and dosing'])
  assert.deepEqual([one.us, one.branches.length, one.index], ['One of us', 1, 4])
})
