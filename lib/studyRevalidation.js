import { revalidatePath } from 'next/cache'
import { studyPagePaths } from './studyPagePaths.js'

// The study pages are statically regenerated on long windows (/trials every 30
// minutes, a study page every 12 hours). Call this with the study's slug, and any it
// had before, after any write that changes a study so an approval, direct publish or
// removal shows up right away.
export function revalidateStudyPages(...slugs) {
  for (const path of studyPagePaths(slugs)) revalidatePath(path)
}
