import { trainingDefaults } from '../../lib/trainingPage.js'

function trainingField(name, title, rows) {
  return {
    name,
    title,
    type: rows ? 'text' : 'string',
    ...(rows && { rows }),
    group: 'training',
    fieldset: 'trainingSet',
    initialValue: trainingDefaults[name]
  }
}

const pageContent = {
  name: 'pageContent',
  title: 'Page Content',
  type: 'document',
  // Singleton - only one instance
  __experimental_actions: ['update', 'publish'],
  groups: [
    { name: 'studies', title: 'Studies Page' },
    { name: 'team', title: 'Team Page' },
    { name: 'publications', title: 'Publications Page' },
    { name: 'news', title: 'News Page' },
    { name: 'contact', title: 'Contact Page' },
    { name: 'training', title: 'Training Page' },
    { name: 'yearInReview', title: 'Year in Review' },
  ],
  fieldsets: [
    { name: 'studiesSet', title: 'Studies page (/trials)', options: { collapsible: true, collapsed: false } },
    { name: 'teamSet', title: 'Team page (/team)', options: { collapsible: true, collapsed: true } },
    { name: 'publicationsSet', title: 'Publications page (/publications)', options: { collapsible: true, collapsed: true } },
    { name: 'newsSet', title: 'News page (/news)', options: { collapsible: true, collapsed: true } },
    { name: 'contactSet', title: 'Contact page (/contact)', options: { collapsible: true, collapsed: true } },
    { name: 'trainingSet', title: 'Research training (/training)', options: { collapsible: true, collapsed: false } },
    { name: 'yearInReviewSet', title: 'Year in review (/year-in-review)', options: { collapsible: true, collapsed: true } },
  ],
  fields: [
    // Studies Page
    {
      name: 'studiesEyebrow',
      title: 'Eyebrow Text',
      type: 'string',
      group: 'studies',
      fieldset: 'studiesSet',
      description: 'Appears above the title on the Studies page (/trials).',
      initialValue: 'Clinical Research'
    },
    {
      name: 'studiesTitle',
      title: 'Page Title',
      type: 'string',
      group: 'studies',
      fieldset: 'studiesSet',
      description: 'Main heading on the Studies page (/trials).',
      initialValue: 'Active Studies'
    },
    {
      name: 'studiesDescription',
      title: 'Description',
      type: 'text',
      rows: 3,
      group: 'studies',
      fieldset: 'studiesSet',
      description: 'Subtext under the heading on the Studies page (/trials).',
      initialValue: 'The details on this site are oriented to healthcare providers. Please contact us if you have questions about eligibility for your patients.'
    },

    // Team Page
    {
      name: 'teamEyebrow',
      title: 'Eyebrow Text',
      type: 'string',
      group: 'team',
      fieldset: 'teamSet',
      description: 'Small label above the title on the Team page (/team).',
      initialValue: 'Our Team'
    },
    {
      name: 'teamTitle',
      title: 'Page Title',
      type: 'string',
      group: 'team',
      fieldset: 'teamSet',
      description: 'Optional main title (leave blank to show only eyebrow)',
      initialValue: 'Our Team'
    },
    {
      name: 'teamDescription',
      title: 'Description',
      type: 'text',
      rows: 3,
      group: 'team',
      fieldset: 'teamSet',
      description: 'Optional subtext below the title on the Team page (/team).',
      initialValue: 'Meet the people behind our research and operations.'
    },

    // Publications Page
    {
      name: 'publicationsTitle',
      title: 'Title Template',
      type: 'string',
      group: 'publications',
      fieldset: 'publicationsSet',
      description: 'Use {count} and {year} as placeholders. E.g., "{count} publications since {year}"',
      initialValue: '{count} publications since {year}'
    },
    {
      name: 'publicationsDescription',
      title: 'Description',
      type: 'text',
      rows: 3,
      group: 'publications',
      fieldset: 'publicationsSet',
      description: 'Optional subtext under the heading on the Publications page (/publications).',
      initialValue: ''
    },

    // News Page
    {
      name: 'newsEyebrow',
      title: 'Eyebrow Text',
      type: 'string',
      group: 'news',
      fieldset: 'newsSet',
      description: 'Small label above the title on the News page (/news).',
      initialValue: 'Latest Updates'
    },
    {
      name: 'newsTitle',
      title: 'Page Title',
      type: 'string',
      group: 'news',
      fieldset: 'newsSet',
      initialValue: 'News'
    },
    {
      name: 'newsDescription',
      title: 'Description',
      type: 'text',
      rows: 3,
      group: 'news',
      fieldset: 'newsSet',
      description: 'Optional subtext below the title on the News page (/news).',
      initialValue: ''
    },

    // Contact Page
    {
      name: 'contactTitle',
      title: 'Page Title',
      type: 'string',
      group: 'contact',
      fieldset: 'contactSet',
      description: 'Main heading on the Contact page (/contact).',
      initialValue: 'Contact us'
    },
    {
      name: 'contactDescription',
      title: 'Description',
      type: 'text',
      rows: 3,
      group: 'contact',
      fieldset: 'contactSet',
      description: 'Optional subtext below the heading on the Contact page (/contact).',
      initialValue: ''
    },
    {
      name: 'contactLocationsTitle',
      title: 'Locations Section Title',
      type: 'string',
      group: 'contact',
      fieldset: 'contactSet',
      description: 'Heading for the Locations sidebar on the Contact page (/contact).',
      initialValue: 'Locations'
    },

    // Training Page
    trainingField('trainingEyebrow', 'Small label above the title (optional)'),
    {
      ...trainingField('trainingTitle', 'Page title'),
      description: 'The menu label stays “Research training” when you change the page title.'
    },
    trainingField('trainingDescription', 'Introduction and search description', 3),
    {
      name: 'trainingTopics',
      title: 'Training topics',
      description: 'Start each heading and description with an action verb. Drag topics to change their order on the page.',
      group: 'training',
      fieldset: 'trainingSet',
      type: 'array',
      initialValue: trainingDefaults.trainingTopics,
      of: [{
        name: 'trainingTopic',
        type: 'object',
        title: 'Topic',
        fields: [
          { name: 'title', title: 'Heading', type: 'string', validation: Rule => Rule.required() },
          { name: 'description', title: 'Description', type: 'text', rows: 3, validation: Rule => Rule.required() }
        ],
        preview: { select: { title: 'title', subtitle: 'description' } }
      }]
    },
    {
      ...trainingField('trainingInquiryLabel', 'Inquiry button text'),
      description: 'Opens the contact form with research training selected. Edit the form prompt in Contact Routing & Emails.'
    },

    // Year in Review
    {
      name: 'yearInReviewStories',
      title: 'Introductions',
      description: 'Optional. Add a year to show your own introduction on that year\u2019s page, under the opening sentence the site writes from the counts. The numbers and charts are always counted from the publication list.',
      group: 'yearInReview',
      fieldset: 'yearInReviewSet',
      type: 'array',
      of: [{
        name: 'yearInReviewStory',
        type: 'object',
        title: 'Introduction',
        fields: [
          {
            name: 'year',
            title: 'Year',
            type: 'number',
            validation: Rule => Rule.required().integer().min(2000).max(2100)
          },
          {
            name: 'story',
            title: 'Introduction',
            type: 'text',
            rows: 8,
            description: 'Leave a blank line between paragraphs.',
            validation: Rule => Rule.required()
          }
        ],
        preview: { select: { title: 'year', subtitle: 'story' } }
      }],
      validation: Rule => Rule.custom((stories) => {
        const years = (stories || []).map((entry) => entry?.year).filter(Boolean)
        return new Set(years).size === years.length || 'Each year can have one introduction.'
      })
    },
  ],
  preview: {
    prepare() {
      return {
        title: 'Page Content',
        subtitle: 'Headers and descriptions for all pages'
      }
    }
  }
}

export default pageContent
