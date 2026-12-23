import { revalidatePath } from 'next/cache'

// A year is shared by the publications page and researcher profiles. Invalidate
// its parent layout so every year regenerates with the same edits as the pages.
const PUBLICATION_PATHS = [
  { path: '/', type: 'page' },
  { path: '/publications', type: 'page' },
  { path: '/api/publications/year', type: 'layout' },
  { path: '/team', type: 'layout' },
  // The letter and every year's page are counted from the same list.
  { path: '/year-in-review', type: 'layout' },
  // A route handler has no /page tag.
  { path: '/publications/feed.xml' },
]

export function revalidatePublicationPages() {
  for (const { path, type } of PUBLICATION_PATHS) revalidatePath(path, type)
  return PUBLICATION_PATHS
}

// A committed edit is still a success if invalidating the pages fails. The
// dedicated revalidation endpoint instead reports a failure to the workflow.
export function revalidateAfterPublicationWrite() {
  try {
    revalidatePublicationPages()
  } catch (error) {
    console.warn('[pubmed] Failed to revalidate publication pages', error)
  }
}
