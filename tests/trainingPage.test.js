import assert from 'node:assert/strict'
import test from 'node:test'

import {
  resolveTrainingPage,
  trainingContactCopy,
  trainingDefaults,
} from '../lib/trainingPage.js'
import pageContent from '../sanity/schemas/pageContent.js'

test('an existing listing page becomes a general research training page', () => {
  const page = resolveTrainingPage({
    trainingEyebrow: 'Training',
    trainingTitle: 'Opportunities',
    trainingDescription: 'Open roles, how to apply, and highlights from past trainees.'
  })

  assert.equal(page.trainingTitle, 'Research training')
  assert.equal(page.trainingEyebrow, '')
  assert.match(page.trainingOverview, /medical director/)
  assert.match(page.trainingOverview, /central coordinating team/)
  assert.doesNotMatch(page.trainingOverview, /[{}]/)
  assert.equal(page.trainingTopics.length, 5)
  assert.match(page.trainingInquiryText, /during or after specialty training/)
  assert.match(page.trainingInquiryText, /availability of supervisors/)
  assert.doesNotMatch(JSON.stringify(page), /fellowship|how to apply|open roles/i)
})

test('the public page uses Studio copy and topic order, including an intentionally empty list', () => {
  const fields = pageContent.fields.filter(field => field.group === 'training')
  const initialValues = Object.fromEntries(fields.map(field => [field.name, field.initialValue]))
  assert.deepEqual(trainingDefaults, initialValues)
  assert.deepEqual(resolveTrainingPage(null), resolveTrainingPage(initialValues))
  const edited = {
    ...initialValues,
    trainingTitle: 'Kidney research training',
    trainingOverview: 'Learn how we run trials in London.',
    trainingInquiryLabel: 'Ask us a question',
    trainingTopics: [trainingDefaults.trainingTopics[3], trainingDefaults.trainingTopics[0]]
  }
  assert.deepEqual(resolveTrainingPage(edited), edited)
  assert.deepEqual(resolveTrainingPage({ trainingTopics: [] }).trainingTopics, [])
})

test('the training overview uses current counts in both default and staff-written copy', () => {
  const trainingCounts = { investigators: 15, studies: 47, hospitals: 4 }
  const page = resolveTrainingPage({ trainingCounts })
  assert.match(page.trainingOverview, /15 clinical investigators and 47 active studies across 4 hospitals/)
  const edited = { trainingCounts, trainingOverview: 'We have {studies} studies. Meet our {investigators} investigators.' }
  assert.equal(resolveTrainingPage(edited).trainingOverview, 'We have 47 studies. Meet our 15 investigators.')
  assert.equal(resolveTrainingPage({ ...edited, trainingCounts: null }).trainingOverview, 'We have studies. Meet our investigators.')
})

test('the training contact prompt invites a short inquiry and respects staff edits', () => {
  const old = trainingContactCopy({
    label: 'Interested in research training opportunities',
    description: 'Fellowships, studentships, or research placements',
    messagePlaceholder: 'Tell us what you are looking for and attach a CV.'
  })
  assert.equal(old.label, 'Research training')
  assert.doesNotMatch(old.description, /fellowship/i)
  assert.doesNotMatch(old.messagePlaceholder, /attach/i)
  assert.match(old.messagePlaceholder, /what you would like to learn/)

  const custom = { label: 'Training inquiry', description: 'Ask about research.', messagePlaceholder: 'Which topic interests you?' }
  assert.deepEqual(trainingContactCopy(custom), custom)
})
