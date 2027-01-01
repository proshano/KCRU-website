import { defineConfig } from 'sanity'
import { deskTool } from 'sanity/desk'
import { visionTool } from '@sanity/vision'
import { PRIVATE_RECORD_TYPES } from './lib/privateRecords'
import { schemaTypes } from './sanity/schemas'
import { pubmedCacheTool } from './sanity/plugins/pubmedCacheTool'
import { trialSyncAction } from './sanity/plugins/trialSyncAction'
import { studyUpdateSendAction } from './sanity/plugins/studyUpdateSendAction'
import { seoRefreshAction } from './sanity/plugins/seoRefreshAction'

const projectId = process.env.SANITY_STUDIO_PROJECT_ID
const dataset = process.env.SANITY_STUDIO_DATASET

if (!projectId) {
  throw new Error('Missing SANITY_STUDIO_PROJECT_ID. Set it in the environment.')
}

if (!dataset) {
  throw new Error('Missing SANITY_STUDIO_DATASET. Set it in the environment.')
}

export default defineConfig({
  name: 'kcru-website',
  title: 'KCRU Website',
  projectId,
  dataset,
  plugins: [
    deskTool(),
    visionTool(),
    seoRefreshAction(),
    pubmedCacheTool(),
    trialSyncAction(),
    studyUpdateSendAction()
  ],
  schema: {
    types: schemaTypes,
  },
  // Studio gives a new or duplicated document an id without a dot, and anyone can read a
  // document with such an id (lib/privateRecords.js). These records come from the site's forms,
  // and staff add subscribers at /admin/people.
  document: {
    newDocumentOptions: (templates) =>
      templates.filter(({ templateId }) => !PRIVATE_RECORD_TYPES.includes(templateId)),
    actions: (actions, { schemaType }) =>
      PRIVATE_RECORD_TYPES.includes(schemaType) ? actions.filter(({ action }) => action !== 'duplicate') : actions,
  },
})
