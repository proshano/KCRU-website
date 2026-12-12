import assert from 'node:assert/strict'
import test from 'node:test'

import { getTrialMatchTurn } from '../lib/trialMatchTurn.js'

const studies = [
  { _id: 'iga', status: 'recruiting', title: 'IgA nephropathy', inclusionCriteria: ['eGFR 20 to 60', 'ACR ≥ 30 mg/mmol'] },
  { _id: 'hd', status: 'recruiting', title: 'Hemodialysis', inclusionCriteria: ['Adults on maintenance hemodialysis'] },
  { _id: 'pd', status: 'recruiting', title: 'Peritoneal dialysis', inclusionCriteria: ['Receiving peritoneal dialysis'] },
]
const user = (content) => ({ role: 'user', content })
const assistant = (content) => ({ role: 'assistant', content })

function turn(messages, profile, generate = () => assert.fail('Unexpected model call')) {
  return getTrialMatchTurn({ studies, messages, profile }, generate)
}

test('a complete shorthand profile needs no extraction call or invented status', async () => {
  const result = await turn([user('GFR 40 ACR 45 IgA')])
  assert.equal(result.rankingPending, true)
  assert.equal(result.profile.egfr, 40)
  assert.equal(result.profile.diagnosis, 'IgA nephropathy')
  assert.equal(result.profile.dialysisStatus, null)
  assert.match(result.reply, /ACR 45 mg\/mmol/)
  const exact = await turn([user('IgAN, eGFR 34.5, PCR 0.75 g/g')])
  assert.match(exact.reply, /PCR 0.75 g\/g/)
})

test('dialysis shorthand can go straight to ranking without unrelated follow-ups', async () => {
  for (const [input, status] of [['On hemodialysis', 'hemodialysis'], ['Peritoneal dialysis', 'peritoneal_dialysis'], ['On dialysis', 'any_dialysis']]) {
    const result = await turn([user(input)])
    assert.equal(result.profile.dialysisStatus, status)
    assert.equal(result.rankingPending, true)
  }
})

test('an optional urine question can be answered or skipped without a second extraction call', async () => {
  const initial = user('IgA nephropathy, eGFR 42')
  const first = await turn([initial])
  assert.equal(first.rankingPending, false)
  assert.match(first.reply, /ACR/)
  assert.match(first.rankingPreview, /eGFR 42/)
  for (const answer of ['ACR 48', 'Not available']) {
    const next = await turn([initial, assistant(first.reply), user(answer)], first.profile)
    assert.equal(next.rankingPending, true)
    assert.equal(next.profile.egfr, 42)
    assert.equal(next.profile.urineProtein.acr.reportedValue, answer === 'ACR 48' ? 48 : null)
  }
})

test('free text, conflicting values, negatives and unknown units use the conversation model intact', async () => {
  for (const input of [
    'No IgAN, eGFR 40', 'IgAN eGFR 45, now eGFR 36', 'IgAN eGFR 38 ACR 25 mg/L',
    'Previously on dialysis', 'IgAN eGFR 42 and diabetes', 'IgAN eGFR 42 PCR 0.3 g/g ACR 8',
    'eGFR 220 IgAN', 'IgAN eGFR < 25', 'CKD stage 4 not on dialysis', 'hello',
  ]) {
    let calls = 0
    const result = await turn([user(input)], {}, async ({ messages }) => {
      calls++
      assert.equal(messages.at(-1).content, input)
      return { assistantReply: 'What is the diagnosis?', readyForMatching: false, patientProfile: {} }
    })
    assert.equal(calls, 1, input)
    assert.equal(result.rankingPending, false)
    assert.equal(result.profile.diagnosis, null, input)
  }
})

test('editing a multi-turn search re-reads the history when there is no saved profile', async () => {
  const first = await turn([user('IgAN eGFR 40')])
  const changed = [user('FSGS eGFR 55'), assistant(first.reply), user('ACR 12')]
  const updated = await turn(changed, {}, async ({ messages }) => {
    assert.deepEqual(messages, changed)
    return { patientProfile: { diagnosis: 'FSGS', egfr: 55 }, readyForMatching: true }
  })
  assert.equal(updated.profile.diagnosis, 'FSGS')
  assert.equal(updated.profile.egfr, 55)
  assert.equal(updated.profile.urineProtein.acr.reportedValue, 12)
})

test('a known eGFR does not trigger a redundant kidney function question', async () => {
  const result = await getTrialMatchTurn({
    messages: [user('ADPKD eGFR 28')],
    studies: [{
      _id: 'imaging', title: 'Imaging in ADPKD', status: 'recruiting',
      inclusionCriteria: ['For CKD stage 1-5: Estimated GFR < 90', 'For patients on maintenance hemodialysis: 3 months of therapy'],
    }],
  })
  assert.equal(result.rankingPending, true, result.reply)
})
