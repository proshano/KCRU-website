// Shared Studio initial values and server fallbacks for older Page Content records.
export const trainingDefaults = {
  trainingEyebrow: '',
  trainingTitle: 'Learn to run clinical trials',
  trainingDescription: 'Physicians and medical trainees gain hands-on experience in the areas critical to study success.',
  trainingTopics: [
    {
      _type: 'trainingTopic',
      _key: 'conduct',
      title: 'Serve as a study physician',
      description: 'Identify eligible patients, discuss participation, care for trial participants, and monitor safety.'
    },
    {
      _type: 'trainingTopic',
      _key: 'operations',
      title: 'Direct a clinical trials unit',
      description: 'Assess new studies, develop budgets, obtain ethics approval, organize research teams, improve participant recruitment and retention, and prepare for monitoring visits and audits.'
    },
    {
      _type: 'trainingTopic',
      _key: 'coordination',
      title: 'Coordinate multicentre trials',
      description: 'Help hospitals open studies, resolve questions about study protocols, and monitor recruitment, retention, and data quality across sites.'
    },
    {
      _type: 'trainingTopic',
      _key: 'ai',
      title: 'Use artificial intelligence',
      description: 'Develop and evaluate tools to identify potential trial participants and extract research data from medical records.'
    },
    {
      _type: 'trainingTopic',
      _key: 'methods',
      title: 'Design feasible studies',
      description: 'Learn how various elements of study design determine the trustworthiness of data and where operational constraints call for design choices that make a study feasible.'
    }
  ],
  trainingInquiryTitle: 'Interested in training with us?',
  trainingInquiryText: [
    'We would like to hear from you if you are considering a dedicated period of research training during or after specialty training.',
    'Tell us about your background, what you would like to learn, and when you hope to start.',
    'Opportunities depend on current projects and the availability of supervisors.',
  ].join(' '),
  trainingInquiryLabel: 'Inquire about research training'
}

export const trainingInquiryPath = '/contact?reason=training'

export function trainingTitle(value) {
  const title = value?.trim()
  return !title || title === 'Opportunities' ? trainingDefaults.trainingTitle : title
}

export function resolveTrainingPage(content) {
  const page = { ...trainingDefaults }
  for (const field of Object.keys(trainingDefaults)) {
    if (typeof content?.[field] === 'string' && content[field].trim()) {
      page[field] = content[field].trim()
    }
  }

  // The old listing page saved its placeholder headings in Sanity.
  page.trainingTitle = trainingTitle(content?.trainingTitle)
  if (['Training', 'Join Our Team'].includes(page.trainingEyebrow)) page.trainingEyebrow = ''
  if (page.trainingDescription === 'Open roles, how to apply, and highlights from past trainees.') {
    page.trainingDescription = trainingDefaults.trainingDescription
  }
  if (Array.isArray(content?.trainingTopics)) {
    page.trainingTopics = content.trainingTopics.filter(topic => topic?.title?.trim() && topic.description?.trim())
  }
  return page
}

export const trainingContactDefaults = {
  label: 'Research training',
  description: 'A short note is enough to start a conversation.',
  messagePlaceholder: 'Tell us about your background, what you would like to learn, and when you hope to start.'
}

export function trainingContactCopy({ label, description, messagePlaceholder }) {
  // Replace just the former stock prompts until the routing document is updated.
  const oldDescription = /^Fellowships, studentships, or research placements\.?$/i
  return {
    label: !label || label.trim() === 'Interested in research training opportunities'
      ? trainingContactDefaults.label : label,
    description: !description || oldDescription.test(description.trim())
      ? trainingContactDefaults.description : description,
    messagePlaceholder: !messagePlaceholder || messagePlaceholder.trim() === 'Tell us what you are looking for and attach a CV.'
      ? trainingContactDefaults.messagePlaceholder : messagePlaceholder
  }
}
