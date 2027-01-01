import { defineConfig } from 'sanity'
import { deskTool } from 'sanity/desk'
import { visionTool } from '@sanity/vision'
import { PRIVATE_RECORD_TYPES, PRIVATE_SINGLETONS, privateRecordId } from './lib/privateRecords'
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
    deskTool({
      // A private record there is only one of opens directly, because its list could not create it.
      structure: (S) =>
        S.list()
          .title('Content')
          .items(
            S.documentTypeListItems().map((item) => {
              const type = item.getId()
              if (!PRIVATE_SINGLETONS.includes(type)) return item
              return item.child(S.document().schemaType(type).documentId(privateRecordId(type, 'main')))
            })
          ),
    }),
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
  // document with such an id (lib/privateRecords.js). These records come from the site's forms
  // and admin pages, and staff add subscribers at /admin/people.
  document: {
    newDocumentOptions: (templates) =>
      templates.filter(({ templateId }) => !PRIVATE_RECORD_TYPES.includes(templateId)),
    actions: (actions, { schemaType }) => {
      if (!PRIVATE_RECORD_TYPES.includes(schemaType)) return actions
      const hidden = PRIVATE_SINGLETONS.includes(schemaType) ? ['duplicate', 'delete', 'unpublish'] : ['duplicate']
      return actions.filter(({ action }) => !hidden.includes(action))
    },
  },
})
