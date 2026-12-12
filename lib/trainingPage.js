// Shared Studio initial values and server fallbacks for older Page Content records.
export const trainingDefaults = {
  trainingEyebrow: '',
  trainingTitle: 'Research training',
  trainingDescription: 'We welcome inquiries from physicians and medical trainees interested in learning how to design and conduct clinical research in nephrology.',
  trainingOverview: 'Our investigators and research coordinators conduct industry-sponsored and investigator-initiated clinical trials across London, Ontario. We also coordinate multicentre trials involving hospitals across Canada and internationally.',
  trainingTeamLabel: 'Meet our team',
  trainingStudiesLabel: 'Explore our studies',
  trainingLearningTitle: 'Learning to run clinical trials',
  trainingLearningIntro: [
    'We offer clinicians hands-on training that integrates research methods with the day-to-day work of running clinical trials. You can combine this experience with a graduate program in clinical research methods.',
    'You go beyond the classroom by working alongside investigators and research coordinators on several studies. You see how they put each protocol into practice, how eligibility criteria affect recruitment and how study visits fit into clinical care.',
    'This training prepares you to serve as medical director of a clinical trials unit and to help run a multicentre trial as part of its central coordinating team.',
  ].join('\n\n'),
  trainingTopics: [
    {
      _type: 'trainingTopic',
      _key: 'methods',
      title: 'Clinical research methods',
      description: [
        'You learn how study design and trial operations shape each other. The aim is to design studies that answer clinical questions reliably with the staff, clinic time and funding available at each site.',
        'For example, measuring quality of life at routine visits can save money and spare patients an extra trip. If sicker patients return sooner, could the timing of those visits bias the results? You assess whether a phone call at a fixed time after enrolment would give a more reliable answer and whether sites can staff and fund those calls.'
      ].join('\n\n')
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
      description: 'Helping hospitals open studies, resolving questions about study protocols and monitoring recruitment and data quality across sites.'
    },
    {
      _type: 'trainingTopic',
      _key: 'conduct',
      title: 'Conducting clinical trials',
      description: 'Identifying eligible patients, discussing participation, caring for trial participants and monitoring safety.'
    },
    {
      _type: 'trainingTopic',
      _key: 'operations',
      title: 'Running a clinical trials unit',
      description: 'Assessing new studies, developing budgets, obtaining ethics approval, organizing research teams and preparing for monitoring visits and audits.'
    }
  ],
  trainingInquiryTitle: 'Interested in training with us?',
  trainingInquiryText: 'Tell us where you are in your training or career, what you would like to learn and when you hope to start.\n\nOpportunities depend on current projects and the availability of supervisors.',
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
  messagePlaceholder: 'Tell us about your background, what you would like to learn and when you hope to start.'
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
