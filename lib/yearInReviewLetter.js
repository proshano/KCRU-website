import { getProvenanceIds, getPublicationKey, normalizeDoi } from './publicationIdentity.js'
import { getPublicationHref } from './publicationUtils.js'
import { groupCrystal, paperCrystal, personCrystal } from './snowCrystal.js'
import { buildInvestigatorRoster, displayTitle, isSameJournal, pluralize } from './yearInReview.js'

// The holiday letter at `/year-in-review`: what the investigators published over a span of
// years, in their own voice. Every publication, conference abstracts included, is a snow
// crystal (lib/snowCrystal.js). The counts are written from the publication list
// (`buildLetterOpening`), and the rest is fixed copy.
//
// `[385 pregnancies after donation](42914154)` links those words to a paper, by PMID, or by DOI
// for a record PubMed does not index. Link the few words that name the study or what it found,
// never a whole sentence, and give each paper words of its own. When a paper leaves the
// publication list its words stay and only the link goes, without an error, so check the
// sentence. In the "Thank you", an address in place of the PMID opens another site.
//
// Rules for the copy:
// - It is written by the group, as "we" and "us". Apart from the "Thank you" at the end, it
//   never addresses the reader as "you", and it never says how many of us there are.
// - Everything we published, conference abstracts included, is "our publications". "Paper" is
//   for one particular paper.
// - The papers in the strongest journals come first within a story and in each person's news.
//   The page tells the stories in the order they have here, which the director chose.
// - Plain sentences with the numbers in them. No jokes, no asides, and no closing lines that
//   sum up the point.
// - A finding is stated only from the paper's abstract, never from its title or lay summary.
// - No hedges: the size of a study, its limitations, and what it could not show stay in the
//   paper. A harm or an endpoint that was missed is a result, so it stays, as a number.
// - Studies still in progress are left out. Most have no published protocol, so naming the
//   few that do would pass over the rest.
// - "Led" means first or last author. Everyone else on the byline is "an author". A person
//   PubMed lists only among a trial's investigators is "an investigator". AGENTS.md says when
//   a name in such a list can be trusted to be ours.
// - Everyone on the roster has one entry in the news, in alphabetical order. The name is the
//   heading, so the entry uses the first name and no pronoun.
export const yearInReviewLetter = {
  fromYear: 2024,
  toYear: 2026,
  name: 'The 2026 holiday letter',
  title: 'No two alike',
  subtitle: 'A celebration of collaboration',
  presenter: 'London Kidney Clinical Research presents publications 2024-2026 in snowflakes',
  // The preview shown when the link is shared: the top of the page at 1200 by 630.
  shareImage: '/holiday/letter-2026.jpg',
  sections: [
    {
      id: 'genetics',
      heading: 'Kidney genetics',
      paragraphs: [
        'More of us have worked together on Dervla Connaughton’s genetics studies than on anything else. In 2026, six of us reported in Kidney International that 23% of 231 people who had received a kidney transplant had a [disease-causing variant](41903706). Among those with a variant, testing changed the diagnosis in 37%.',
        'Nine of us were authors of the kidney genetics clinic’s [2024 report](39990878), which found a genetic cause of kidney disease in 85 of the 256 families referred to it. Eleven of us were authors of its [2025 report](40282368) on 125 adults aged 50 and older with chronic kidney disease, 38% of whom had a disease-causing variant.',
      ],
    },
    {
      id: 'donors',
      heading: 'Living kidney donors',
      paragraphs: [
        'Several of us spent these years finding out what happens to people after they donate a kidney.',
        'In JAMA, Amit Garg led a study that followed [924 donors from 17 transplant centers](38780499) for a median of 7.3 years. Hypertension developed in 17% of them, the same as in similar people who had not donated. More donors had an eGFR between 30 and 60 at least once (47% compared with 5%), although their eGFR declined more slowly after the initial drop.',
        'Our former fellow Carol Wang led a second study in JAMA with Amit. It looked at [385 pregnancies after donation](42914154). Gestational hypertension, preeclampsia, or eclampsia was diagnosed during a hospital stay in 11.9% of them, compared with 8.3% of matched pregnancies in women who had not donated. Babies were small for gestational age in 13.8%, compared with 7.9%. Most pregnancies after donation were uncomplicated.',
        'The study in Annals of Internal Medicine was of [men who had donated](41213151) by laparoscopic surgery. Over a median of nine years, 7.8% had an operation for a scrotal fluid collection, compared with 0.2% of men who had not donated.',
        'In AJKD, 928 of 941 donors had [normal or high self-esteem](42637175) before surgery. So did 96% to 98% of those seen at each visit over the next five years.',
      ],
    },
    {
      id: 'trials',
      heading: 'And we worked on major clinical trials',
      lists: [
        {
          heading: 'What worked',
          findings: [
            {
              topic: 'Fish oil on hemodialysis',
              text: 'Compared with placebo, 4 g of n-3 fatty acids a day lowered the rate of [serious cardiovascular events](41201837) by 43% (hazard ratio 0.57, 95% CI 0.47 to 0.70).',
              authors: ['louise-moist'],
            },
            {
              topic: 'Empagliflozin in chronic kidney disease',
              text: 'Over about four years, [kidney disease progressed](39453837) or a cardiovascular death occurred in 26.2% of people given empagliflozin and 30.3% of those given placebo (hazard ratio 0.79, 95% CI 0.72 to 0.87). The drug was stopped after the first two years, and its benefit lasted for up to 12 months more.',
              investigators: ['louise-moist'],
            },
            {
              topic: 'Ravulizumab for IgA nephropathy',
              text: 'At 34 weeks, [proteinuria was 43% lower](42912700) than with placebo (99% CI 30% to 54%).',
              investigators: ['susan-huang'],
            },
            {
              topic: 'Atrasentan for IgA nephropathy',
              text: 'At 36 weeks, atrasentan had [reduced proteinuria by 36%](39460694) relative to placebo (95% CI 26% to 45%). Over 2.5 years, [eGFR declined more slowly](42242268) than with placebo, by 1.4 mL/min/1.73 m² a year (95% CI 0.5 to 2.3). Four weeks after treatment stopped, the difference in eGFR was 2.4 mL/min/1.73 m² (95% CI \u22120.1 to 4.8).',
              investigators: ['matthew-weir'],
            },
            {
              topic: 'Iptacopan for C3 glomerulopathy',
              text: 'At 6 months, iptacopan had [reduced proteinuria by 35%](41016405) relative to placebo (95% CI 14% to 51%).',
              investigators: ['dervla-connaughton', 'susan-huang', 'pavel-roshanov', 'matthew-weir'],
            },
          ],
        },
        {
          heading: 'What did not work',
          findings: [
            {
              topic: 'Spironolactone on dialysis',
              text: 'It did not reduce [cardiovascular deaths or heart failure admissions](40818850) (hazard ratio 0.92, 95% CI 0.78 to 1.09). The trial was stopped early for futility.',
              investigators: ['pavel-roshanov', 'matthew-weir'],
            },
            {
              topic: 'Low-dose rivaroxaban in advanced kidney disease',
              text: 'It did not reduce [cardiovascular events](42240165) (hazard ratio 1.09, 95% CI 0.87 to 1.36). Major bleeding was more common, at 8.8% compared with 6.0% with placebo.',
              authors: ['amit-garg'],
            },
            {
              topic: 'Colchicine around thoracic surgery',
              text: 'It did not prevent [acute kidney injury](42965558), which occurred in 4.7% of patients given colchicine and 4.4% of those given placebo.',
              led: 'amit-garg',
              authors: ['pavel-roshanov'],
            },
            {
              topic: 'A hypotension-avoidance protocol around surgery',
              text: 'In people having noncardiac surgery, withholding blood pressure drugs and aiming for a higher pressure in the operating room did not prevent [acute kidney injury](39490985) (15.1%, compared with 14.4% when the drugs were continued) or [delirium](40456161) (7.3% compared with 7.0%).',
              investigators: ['amit-garg', 'pavel-roshanov'],
              credit: 'Amit Garg (kidney injury) and Pavel Roshanov (both), investigators',
            },
          ],
        },
      ],
    },
    {
      id: 'news',
      heading: 'News from each of us',
      people: [
        {
          slug: 'peter-blake',
          text: 'In 2016, Ontario began to offer multidisciplinary kidney care by predicted risk of kidney failure instead of by eGFR alone. Peter, Arsh Jain, Amit Garg, and Danielle Nash reported in JASN that [fewer people then received it](41854725), with no significant change in how many started dialysis. Peter also co-wrote a study in Nephrology Dialysis Transplantation of almost 6 million adults in Ontario. Those on dialysis were 17% less likely than those with an eGFR of 60 or higher to have used [mental health or addiction services](38017620) in the previous three years.',
        },
        {
          slug: 'dervla-connaughton',
          text: 'Dervla led a review in CJASN that pooled [60 studies of genetic testing](39792540) in 10,107 adults with chronic kidney disease. Testing gave about 40% of them a diagnosis. Dervla also worked on the donor studies of [pregnancy](42914154) and [scrotal surgery](41213151), and on a study in Genetics in Medicine of [209 families](40223730) with congenital anomalies of the kidney and urinary tract. In 41 of them, it found variants that neither parent carried in possible new disease genes.',
        },
        {
          slug: 'andrea-cowan',
          text: 'People on dialysis have about five times the usual risk of breaking a bone. Andrea and Amit Garg built [Dial-Frac](42616053), a score that estimates it, from data on 11,599 people in Ontario. It was published in the Journal of Bone and Mineral Research and needs no bone density scan. With Peter Blake, they also estimated that one in six people with kidney failure in Ontario [die without dialysis or a transplant](40091887).',
        },
        {
          slug: 'amit-garg',
          text: 'Amit led the JAMA study of [blood pressure in kidney donors](38780499) and was an author of the [rivaroxaban trial](42240165). With our former fellow Carol Wang, Amit led the JAMA study of [pregnancy after donation](42914154). In JASN, Amit and Pavel Roshanov described how five large trials of routine hemodialysis care altered the [usual consent process](42623154). Amit also helped to write [guidance in the BMJ](42167774) on how trials that randomize groups of people should state the treatment effect they set out to estimate.',
        },
        {
          slug: 'lakshman-gunaratnam',
          text: 'Kidney injury molecule-1 is best known as a marker of acute kidney injury. Lakshman led a [review in JASN](38353655) of what it does. In the kidney, it turns injured tubule cells into phagocytes that clear dying cells and helps to dampen inflammation. Lakshman also co-wrote a study in the American Journal of Transplantation in which [hearts were transplanted in mice](41692363). Grafts without a protein called ZBP1 were injured less and survived longer.',
        },
        {
          slug: 'andrew-house',
          text: 'Andrew co-wrote two studies of continuous dialysis in intensive care. The first, in Critical Care Medicine, found that about one in three [patients with cirrhosis](42752385) who received it without a liver transplant survived to leave hospital. The second, in Critical Care, found that [higher prescribed doses](41904566) were associated with more deaths in hospital, whichever body weight was used to calculate them. Andrew also worked on the [genetics study in Kidney International](41903706).',
        },
        {
          slug: 'susan-huang',
          text: 'Susan was an author of the [phase 2 trial of ravulizumab](39455063) for IgA nephropathy in JASN and an investigator in the [phase 3 trial](42912700) in the New England Journal of Medicine. Susan also led a study in the Journal of Thrombosis and Haemostasis of 22 people who had survived [thrombotic thrombocytopenic purpura](41564973). The blood-brain barrier was impaired in all of them. A year later it had improved but had not recovered, and brain volume loss had continued.',
        },
        {
          slug: 'arsh-jain',
          text: 'Michael Chiu and Arsh led a study in CMAJ of [outpatients with high potassium](42710931). With Christopher McIntyre, Arsh wrote a review of [dialysis and cognitive impairment](40275017) for Nature Reviews Nephrology. Arsh was also part of an international team that asked why peritoneal dialysis removes more fluid from some people than from others. They reported in JASN that [inherited differences](40669005) explained about half of the variation among 2,723 people.',
        },
        {
          slug: 'christopher-mcintyre',
          text: 'Christopher and Arsh Jain reviewed [dialysis and cognitive impairment](40275017) for Nature Reviews Nephrology and described growing evidence that dialysis itself contributes. For a study in Kidney360, they [scanned the brains of 14 patients](41854748) twice, a year apart. White matter injury progressed in all eight on hemodialysis and in one of the six on peritoneal dialysis. Cognitive scores did not change significantly. Christopher also wrote a review in JASN of how hemodialysis, a life-saving treatment, can [injure the heart, brain, and other organs](38273436).',
        },
        {
          slug: 'louise-moist',
          text: 'Louise was an author of the [fish oil trial](41201837) and an investigator in the [empagliflozin trial](39453837), both in the New England Journal of Medicine. Louise also co-wrote the report in JASN of a [pilot trial](42319856) in people aged 55 and older who had started hemodialysis with a catheter. They were randomized to keep it or to have a fistula attempted. Only one in four eligible patients agreed to take part, and the most common reason for declining was wanting to keep the catheter.',
        },
        {
          slug: 'danielle-nash',
          text: 'Danielle and Amit Garg worked on two studies of children in Ontario. The first, in JASN, followed [4,173 children after acute kidney injury](39018120) that had not needed dialysis. Over a median of 9.7 years, 18% developed chronic kidney disease, needed long-term dialysis or a transplant, or died, compared with 5% of similar children. Deaths did not differ. In the second, in JAMA Network Open, 21% of [children who had survived cancer](40388170) developed chronic kidney disease or hypertension, compared with 16% of other children who had been in hospital (hazard ratio 2.00).',
        },
        {
          slug: 'kyla-naylor',
          text: 'Kyla led the [donor study in Annals of Internal Medicine](41213151) with Amit Garg and was an author of those on [pregnancy](42914154) and [self-esteem](42637175). Kyla also co-wrote a study in JAMA Network Open of 32,770 people in the United States who had received a kidney transplant. Those who [received it before starting dialysis](42848402) lived no longer than those who received it after (hazard ratio for death 1.02, 95% CI 0.96 to 1.07), although delayed graft function and death-censored graft failure were less common.',
        },
        {
          slug: 'pavel-roshanov',
          text: 'Pavel led two studies of what happens to people around noncardiac surgery, each with more than 35,000 patients. The first, in the British Journal of Anaesthesia, found that [eGFR before surgery](39753401) was among the best predictors of cardiac events and that a low eGFR mattered more at age 50 than at age 80. The second, in Anesthesiology, found that 5.8% of patients who left hospital after surgery [died within a year](37713506) of the operation. Pavel was also an investigator in the [iptacopan](41016405) and [spironolactone](40818850) trials.',
        },
        {
          slug: 'brad-urquhart',
          text: 'Brad led a study in Drug Metabolism and Disposition that followed rats as chronic kidney disease developed. Two [liver enzymes that break down drugs](40381485) fell by at least 76% at or just before its onset. Brad also co-wrote a laboratory study in the British Journal of Clinical Pharmacology that [perfused human placentas](42995159) with nirmatrelvir, a COVID-19 antiviral. The drug crossed readily. After three hours at the usual clinical concentration, the level on the fetal side was about a third of that on the maternal side.',
        },
        {
          slug: 'matthew-weir',
          text: 'Matthew was an investigator in the atrasentan trial, published in the [New England Journal of Medicine](39460694) and [The Lancet](42242268), and in the [iptacopan](41016405) and [spironolactone](40818850) trials in The Lancet. Matthew also co-wrote a study in JAMA Internal Medicine of older adults in Ontario taking a drug that blocks the renin-angiotensin system. The 20,063 who [started an SGLT2 inhibitor](40293730) had less hyperkalemia than similar people who did not (hazard ratio 0.89, 95% CI 0.82 to 0.96). In JASN, a [pilot trial](39495569) that Matthew worked on showed that a full trial of anticoagulation for atrial fibrillation on dialysis could be done.',
        },
      ],
    },
  ],
  // The heading and the first paragraph under it read as one sentence.
  thanks: 'Thank you',
  closing: [
    'To everyone who took part in these studies, and to the coordinators, nurses, analysts, students, and trainees who did so much of the work.',
    'A special thank you to Michael Chiu, Hari Iyer, Faisal Rehman, John Johnson, Khaled Lotfy, and Nabil Sultan, members of our division who enabled this work by delivering clinical care and advancing our division’s educational mission.',
    'And thank you once more to Faisal Rehman, who founded the [Showdown in the Downtown](https://www.showdowninthedowntown.com), got into the boxing ring, and literally fought for donations to support our research.',
  ],
  signOff: 'Happy holidays,',
}

// The journals that get a cloud of their own under "Where we published", by the name we use
// for them. `lead` puts a journal in the larger first row.
export const LETTER_JOURNALS = [
  { name: 'New England Journal of Medicine', match: 'N Engl J Med', lead: true },
  { name: 'The Lancet', match: 'Lancet', lead: true },
  { name: 'JAMA', match: 'JAMA', lead: true },
  { name: 'Annals of Internal Medicine', match: 'Ann Intern Med' },
  { name: 'JASN', match: 'J Am Soc Nephrol' },
  { name: 'Kidney International', match: 'Kidney Int' },
  { name: 'AJKD', match: 'Am J Kidney Dis' },
  { name: 'CJASN', match: 'Clin J Am Soc Nephrol' },
]

// Other journals we write out in full, in the stories and on the snowflakes' cards. The
// publication list has them under PubMed's abbreviations.
const OTHER_JOURNALS = [
  { name: 'Canadian Journal of Kidney Health and Disease', match: 'Can J Kidney Health Dis' },
  { name: 'Genes', match: 'Genes' },
  { name: 'Kidney International Reports', match: 'Kidney Int Rep' },
  { name: 'Nephrology Dialysis Transplantation', match: 'Nephrol Dial Transplant' },
  { name: 'Seminars in Dialysis', match: 'Semin Dial' },
]

function journalName(journal) {
  return [...LETTER_JOURNALS, ...OTHER_JOURNALS].find(({ match }) => isSameJournal(match, journal))?.name || journal || ''
}

// The subjects that sort the storm, each with the shape its crystals carry at the tips. A
// publication goes under the first subject that has one of its topics from the publications
// page, and the last subject takes the rest.
export const LETTER_SUBJECTS = [
  { label: 'Transplantation and kidney donation', tip: 'kidneys', topics: ['Living Kidney Donation', 'Kidney Transplantation'] },
  { label: 'Genetics', tip: 'helix', topics: ['Genetic Kidney Disease'] },
  { label: 'Glomerular disease', tip: 'tuft', topics: ['Glomerular Disease'] },
  { label: 'Surgery', tip: 'blade', topics: ['Perioperative and Surgery'] },
  { label: 'Drug safety and dosing', tip: 'tablet', topics: ['Drug Safety', 'Drug Dosing and Metabolism'] },
  { label: 'Dialysis', tip: 'ring', topics: ['Hemodialysis', 'Peritoneal Dialysis', 'Dialysis Vascular Access'] },
  { label: 'Heart and metabolic disease', tip: 'fork', topics: ['Cardiovascular Disease', 'Hypertension', 'Diabetes and Metabolism', 'Obesity'] },
  { label: 'Everything else', tip: 'chevron', topics: [] },
]

function subjectOf(publication) {
  const topics = new Set(publication?.topics || [])
  const found = LETTER_SUBJECTS.findIndex((subject) => subject.topics.some((topic) => topics.has(topic)))
  return found < 0 ? LETTER_SUBJECTS.length - 1 : found
}

// What the letter says of a publication, and where it links: to the paper on the journal's own
// site, which the DOI opens. The publications page, which links to PubMed, has the address of
// a record without a DOI.
function describePaper(publication) {
  return {
    id: getPublicationKey(publication),
    title: displayTitle(publication),
    journal: journalName(publication.journal),
    year: Number(publication.year) || null,
    href: getPublicationHref({ doi: normalizeDoi(publication.doi) }) || getPublicationHref(publication) || '',
  }
}

/**
 * What the browser needs to draw the storm: the investigators by surname, which is also
 * their order along a crystal's arm, the subjects, the journals of `LETTER_JOURNALS`, and
 * every publication from the oldest to the newest with the positions of its investigators in
 * `people`. The storm, the crystals, and the music call each one a paper, conference
 * abstracts included. A paper's `shelf` is the position of its journal, or -1. Takes the
 * review of a span.
 */
export function buildStorm(review) {
  const people = review?.investigators || []
  const place = new Map(people.map((person, index) => [person.id, index]))
  const papers = (review?.publications || [])
    .map(({ publication, team }) => ({
      ...describePaper(publication),
      month: Number(String(publication.publishedAt || '').slice(5, 7)) || 1,
      day: Number(String(publication.publishedAt || '').slice(8, 10)) || 1,
      team: team.map((id) => place.get(id)).sort((a, b) => a - b),
      subject: subjectOf(publication),
      shelf: LETTER_JOURNALS.findIndex(({ match }) => isSameJournal(match, publication.journal)),
    }))
    .sort((a, b) => a.year - b.year || a.month - b.month || a.day - b.day || a.id.localeCompare(b.id))
  return {
    people: people.map(({ name, shortName, slug }) => ({ name, shortName, slug })),
    subjects: LETTER_SUBJECTS.map(({ label, tip }, index) => ({
      label,
      tip,
      count: papers.filter((paper) => paper.subject === index).length,
    })),
    journals: LETTER_JOURNALS.map(({ name, lead = false }, index) => ({
      name,
      lead,
      count: papers.filter((paper) => paper.shelf === index).length,
    })),
    papers,
  }
}

/** Who shared papers with whom, as `[place, place, papers]`. */
export function countPairs({ papers = [] } = {}) {
  const counts = new Map()
  for (const { team } of papers) {
    team.forEach((a, index) => {
      for (const b of team.slice(index + 1)) counts.set(`${a}|${b}`, (counts.get(`${a}|${b}`) || 0) + 1)
    })
  }
  return [...counts].map(([key, count]) => [...key.split('|').map(Number), count])
}

/** The order in which people sit in a circle, chosen so that the papers they share, each in
 *  the middle of its people, spread over the whole circle instead of piling up. Starts from
 *  the alphabet and swaps two seats while that helps. */
export function seatPeople({ people = [], papers = [] } = {}) {
  const count = people.length
  const teams = papers.map((paper) => paper.team).filter((team) => team.length > 1)
  const seats = Array.from({ length: count }, (_, person) => person)
  const crowding = () => {
    const at = []
    seats.forEach((person, seat) => {
      const angle = (seat / count) * Math.PI * 2
      at[person] = [Math.cos(angle), Math.sin(angle)]
    })
    const middles = teams.map((team) => [0, 1].map((axis) => team.reduce((sum, person) => sum + at[person][axis], 0) / team.length))
    let total = 0
    middles.forEach(([x, y], index) => {
      // The rim is for faces.
      total += Math.max(0, Math.hypot(x, y) - 0.62) * 60
      for (let other = index + 1; other < middles.length; other += 1) {
        total += 1 / ((middles[other][0] - x) ** 2 + (middles[other][1] - y) ** 2 + 0.02)
      }
    })
    return total
  }
  let least = crowding()
  for (let better = true, rounds = 0; better && rounds < 8; rounds += 1) {
    better = false
    for (let one = 0; one < count; one += 1) {
      for (let two = one + 1; two < count; two += 1) {
        [seats[one], seats[two]] = [seats[two], seats[one]]
        const now = crowding()
        if (now < least - 1e-6) {
          least = now
          better = true
        } else {
          [seats[one], seats[two]] = [seats[two], seats[one]]
        }
      }
    }
  }
  return seats
}

function crystalOf(paper, { people, subjects }) {
  return paperCrystal({
    team: paper.team,
    places: people.length,
    tip: subjects[paper.subject]?.tip,
    words: countWords(paper.title),
    seed: paper.id,
  })
}

/** Every crystal of the letter: one for each paper and each investigator, and `group`, the
 *  one that has a branch for everybody. An investigator's tips show their commonest subject. */
export function growCrystals({ people = [], subjects = [], papers = [] } = {}) {
  const places = people.length
  const pairs = countPairs({ papers })
  return {
    papers: papers.map((paper) => crystalOf(paper, { people, subjects })),
    people: people.map((_, place) => {
      const counts = subjects.map((_, subject) => papers.filter((paper) => paper.subject === subject && paper.team.includes(place)).length)
      return personCrystal({
        place,
        places,
        shared: pairs
          .filter(([a, b]) => a === place || b === place)
          .map(([a, b, count]) => ({ place: a === place ? b : a, papers: count })),
        tip: subjects[counts.indexOf(Math.max(...counts))]?.tip,
      })
    }),
    group: groupCrystal(places),
  }
}

const NUMBER_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']

function numberWord(count) {
  return NUMBER_WORDS[count] ?? String(count)
}

export function countWords(title) {
  return String(title || '').split(/\s+/).filter(Boolean).length
}

/** "One of us", "Eleven of us", "15 of us". */
export function countOfUs(count) {
  const word = numberWord(count)
  return `${word[0].toUpperCase()}${word.slice(1)} of us`
}

const DAY_MS = 24 * 60 * 60 * 1000

/** The letter's opening paragraphs, written from the counts of `buildYearsInReview` in the
 *  group's voice: how much we published, then who wrote with whom. */
export function buildLetterOpening(review) {
  if (!review?.totals?.publications) return []
  const { totals, pairs, possiblePairs, fromYear, toYear } = review
  const span = fromYear === toYear ? `In ${fromYear}` : `From ${fromYear} to ${toYear}`
  const published = [
    `${span}, we had ${pluralize(totals.publications, 'publication')} in ${pluralize(totals.journals, 'journal')}.`,
  ]
  const days = Math.round((Date.UTC(toYear + 1, 0, 1) - Date.UTC(fromYear, 0, 1)) / DAY_MS / totals.publications)
  if (days >= 2 && days <= 10) published.push(`That is about one every ${numberWord(days)} days.`)
  if (!pairs) return [published.join(' ')]

  return [
    published.join(' '),
    `Two or more of us were on ${totals.shared} of our ${pluralize(totals.publications, 'publication')}. ` +
    `Of the ${possiblePairs} possible pairs, ${pairs} shared at least one.`,
  ]
}

// American rules put a comma before the "and", as the rest of the site does.
const NAMES = new Intl.ListFormat('en-US', { style: 'long', type: 'conjunction' })

// Who of us was on the paper of a finding, as one line: "Led by Amit Garg, with Pavel
// Roshanov", "Louise Moist, author" or "Pavel Roshanov and Matthew Weir, investigators". A
// finding with two papers can word its own.
function creditLine({ led, authors, investigators }) {
  const names = (people) => NAMES.format(people.map(({ name }) => name))
  const plural = (people, word) => `${names(people)}, ${word}${people.length === 1 ? '' : 's'}`
  if (led.length) return `Led by ${names(led)}${authors.length ? `, with ${names(authors)}` : ''}`
  if (authors.length) return plural(authors, 'author')
  return investigators.length ? plural(investigators, 'investigator') : ''
}

// `[words](identifier)`. A DOI may have parentheses of its own.
const LINK = /\[([^[\]]+)\]\(((?:[^\s()]|\([^\s()]*\))+)\)/g

/**
 * The letter's copy ready for the page. Each text becomes a list of `{ text }` pieces, and a
 * piece that is a link also has its `paper`, or the `href` of another site. Each section's `papers` are the ones it links
 * to, and its `team` the investigators on them. A finding in a list names its own `team`,
 * with a `credit` line that says what they did. `publications` and `provenance` are what the
 * publications page shows, and `researchers` the roster rows. Anyone who is no longer on the
 * roster is left out.
 */
export function resolveLetter(letter, { publications = [], provenance = {}, researchers = [] } = {}) {
  const roster = buildInvestigatorRoster(researchers)
  const order = new Map(roster.map((investigator, index) => [investigator.id, index]))
  const bySlug = new Map(roster.map((investigator) => [investigator.slug, investigator]))
  const byIdentifier = new Map()
  for (const publication of publications || []) {
    const pmid = String(publication?.pmid || '').trim()
    const doi = normalizeDoi(publication?.doi)
    if (pmid) byIdentifier.set(pmid, publication)
    if (doi) byIdentifier.set(doi, publication)
  }

  const linked = new Map()
  const paperOf = (identifier) => {
    const publication = byIdentifier.get(identifier.toLowerCase())
    if (!publication) return null
    if (!linked.has(publication)) {
      const team = [...new Set(getProvenanceIds(publication, provenance) || [])]
        .filter((id) => order.has(id))
        .sort((a, b) => order.get(a) - order.get(b))
      linked.set(publication, {
        ...describePaper(publication),
        investigators: team.map((id) => {
          const { name, slug } = roster[order.get(id)]
          return { name, slug }
        }),
      })
    }
    return linked.get(publication)
  }
  const pieces = (text) => {
    const output = []
    let from = 0
    for (const match of text.matchAll(LINK)) {
      const [link, words, identifier] = match
      if (match.index > from) output.push({ text: text.slice(from, match.index) })
      const paper = paperOf(identifier)
      if (identifier.startsWith('https://')) output.push({ text: words, href: identifier })
      else output.push(paper ? { text: words, paper } : { text: words })
      from = match.index + link.length
    }
    if (from < text.length) output.push({ text: text.slice(from) })
    return output
  }
  const papersIn = (texts) => [...new Set(texts.flat().flatMap(({ paper }) => paper || []))]
  const pick = (slugs = []) => slugs.flatMap((slug) => {
    const investigator = bySlug.get(slug)
    return investigator ? [{ name: investigator.name, slug }] : []
  })

  // The investigators on the papers a story links to, by surname, for the faces beside its
  // heading. The news has an entry for everyone, so it needs none.
  const withPapers = (section) => {
    const papers = papersIn([
      ...section.paragraphs,
      ...section.lists.flatMap(({ findings }) => findings.map((finding) => finding.text)),
    ])
    const named = new Set(papers.flatMap((paper) => paper.investigators.map(({ name }) => name)))
    const team = section.people.length
      ? []
      : roster.filter(({ name }) => named.has(name)).map(({ name, slug }) => ({ name, slug }))
    return { ...section, papers, team }
  }

  const sections = (letter?.sections || []).map((section) => withPapers({
    id: section.id,
    heading: section.heading,
    paragraphs: (section.paragraphs || []).map(pieces),
    lists: (section.lists || []).map(({ heading = '', findings }) => ({
      heading,
      findings: findings.map(({ topic, text, led, authors, investigators, credit }) => {
        const resolved = pieces(text)
        const roles = { led: pick(led ? [led] : []), authors: pick(authors), investigators: pick(investigators) }
        return {
          topic,
          text: resolved,
          papers: papersIn(resolved),
          team: [...roles.led, ...roles.authors, ...roles.investigators],
          credit: credit || creditLine(roles),
        }
      }),
    })),
    people: (section.people || []).flatMap(({ slug, text }) => {
      const investigator = bySlug.get(slug)
      return investigator ? [{ slug, name: investigator.name, text: pieces(text) }] : []
    }),
  }))
  return { sections, closing: (letter?.closing || []).map(pieces) }
}
