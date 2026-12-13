import assert from 'node:assert/strict'
import test from 'node:test'

import {
  resolveTrainingPage,
  trainingContactCopy,
  trainingDefaults,
  trainingInquiryPath,
} from '../lib/trainingPage.js'
import pageContent from '../sanity/schemas/pageContent.js'

test('an existing listing page becomes a general research training page', () => {
  const page = resolveTrainingPage({
    trainingEyebrow: 'Training',
    trainingTitle: 'Opportunities',
    trainingDescription: 'Open roles, how to apply, and highlights from past trainees.'
  })

  assert.equal(page.trainingTitle, 'Learn to run clinical trials')
  assert.equal(page.trainingEyebrow, '')
  assert.match(page.trainingDescription, /Physicians and medical trainees gain hands-on experience/)
  assert.doesNotMatch(page.trainingDescription, /inquir/i)
  assert.equal(page.trainingTopics.length, 5)
  assert.equal(page.trainingInquiryLabel, 'Inquire about research training')
  assert.equal(trainingInquiryPath, '/contact?reason=training')
  assert.doesNotMatch(JSON.stringify(page), /fellowship|how to apply|open roles/i)
})

test('the public page uses Studio copy and topic order, including an intentionally empty list', () => {
  const fields = pageContent.fields.filter(field => field.group === 'training')
  const initialValues = Object.fromEntries(fields.map(field => [field.name, field.initialValue]))
  assert.deepEqual(resolveTrainingPage(null), initialValues)
  const edited = {
    ...initialValues,
    trainingTitle: 'Kidney research training',
    trainingDescription: 'Learn how we run trials in London.',
    trainingInquiryLabel: 'Ask us a question',
    trainingTopics: [trainingDefaults.trainingTopics[3], trainingDefaults.trainingTopics[0]]
  }
  assert.deepEqual(resolveTrainingPage(edited), edited)
  assert.deepEqual(resolveTrainingPage({ trainingTopics: [] }).trainingTopics, [])
})

test('older Sanity records cannot restore removed headings, paragraphs, or header links', () => {
  const page = resolveTrainingPage({
    trainingLearningTitle: 'Learn to run clinical trials',
    trainingLearningIntro: 'Old introduction',
    trainingOverview: 'Old overview',
    trainingTeamLabel: 'Old team link',
    trainingStudiesLabel: 'Old studies link',
    trainingInquiryTitle: 'Old inquiry heading',
    trainingInquiryText: 'Old inquiry paragraph'
  })
  assert.deepEqual(page, trainingDefaults)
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
