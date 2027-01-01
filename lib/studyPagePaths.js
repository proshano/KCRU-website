// The public pages that show a study: the home page, the study list, and the study's own page.
// Takes every slug the study has or had: its Studio draft can carry another one, and the page at
// an old address has to lead to the new one, or go when the study is removed.
export function studyPagePaths(slugs = []) {
  const cleaned = slugs.map((slug) => String(slug || '').trim()).filter(Boolean)
  return ['/', '/trials', ...new Set(cleaned.map((slug) => `/trials/${slug}`))]
}

// The addresses to keep for a study that moves from one slug to another, so that old links still
// find it. The one it moves to is left out, because it may be moving back.
export function previousSlugsAfterMove(previousSlugs, from, to) {
  return [...new Set([...(previousSlugs || []), from])].filter((slug) => slug !== to)
}
