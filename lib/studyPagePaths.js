// The public pages that show a study: the home page, the study list, and the study's own page.
// Takes every slug the study has, because its Studio draft can carry another one.
export function studyPagePaths(slugs = []) {
  const cleaned = slugs.map((slug) => String(slug || '').trim()).filter(Boolean)
  return ['/', '/trials', ...new Set(cleaned.map((slug) => `/trials/${slug}`))]
}
