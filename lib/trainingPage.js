// Shared Studio initial values and server fallbacks for older Page Content records.
export const trainingDefaults = {
  trainingEyebrow: '',
  trainingTitle: 'Research training',
  trainingDescription: 'We welcome inquiries from physicians and medical trainees who want to learn how to design, lead, and coordinate clinical trials in nephrology.',
  trainingOverview: [
    'Our training prepares you to establish a clinical trials unit, serve as its medical director, or join the central coordinating team of a large multicentre trial.',
    'In London, Ontario, we have {investigators} clinical investigators and {studies} active studies across {hospitals} hospitals. We also coordinate multicentre trials in Canada and abroad.',
  ].join('\n\n'),
  trainingTeamLabel: 'Meet our team',
  trainingStudiesLabel: 'Explore our studies',
  trainingLearningTitle: 'Learn to run clinical trials',
  trainingLearningIntro: 'We offer clinicians hands-on training that integrates research methods with the day-to-day work of running industry-sponsored and investigator-initiated clinical trials.',
  trainingTopics: [
    {
      _type: 'trainingTopic',
      _key: 'methods',
      title: 'Clinical research methods',
      description: 'You learn how study design and trial operations shape each other. The aim is to design studies that answer clinical questions reliably with the staff, clinic time, and funding available at each site.'
    },
    {
      _type: 'trainingTopic',
      _key: 'ai',
      title: 'Artificial intelligence in clinical research',
      description: 'Developing and evaluating tools to identify potential trial participants and extract research data from medical records.'
    },
    {
      _type: 'trainingTopic',
      _key: 'coordination',
      title: 'Coordinating multicentre trials',
      description: 'Helping hospitals open studies, resolving questions about study protocols, and monitoring recruitment and data quality across sites.'
    },
    {
      _type: 'trainingTopic',
      _key: 'conduct',
      title: 'Conducting clinical trials',
      description: 'Identifying eligible patients, discussing participation, caring for trial participants, and monitoring safety.'
    },
    {
      _type: 'trainingTopic',
      _key: 'operations',
      title: 'Running a clinical trials unit',
      description: 'Assessing new studies, developing budgets, obtaining ethics approval, organizing research teams, and preparing for monitoring visits and audits.'
    }
  ],
  trainingInquiryTitle: 'Interested in training with us?',
  trainingInquiryText: [
    'We would like to hear from you if you are considering a dedicated period of research training during or after specialty training.',
    'Tell us about your background, what you would like to learn, and when you hope to start.',
    'Opportunities depend on current projects and the availability of supervisors.',
  ].join('\n\n'),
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
  page.trainingOverview = page.trainingOverview.replace(/\{(investigators|studies|hospitals)\}( ?)/g, (_, key, space) => {
    const count = content?.trainingCounts?.[key]
    return Number.isInteger(count) ? count + space : ''
  })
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
