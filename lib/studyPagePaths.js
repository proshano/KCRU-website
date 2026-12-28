// The public pages that show a study: the home page, the study list, and the study's own page.
// Takes every slug the study has or had: its Studio draft can carry another one, and the page at
// an address it gives up has to go.
export function studyPagePaths(slugs = []) {
  const cleaned = slugs.map((slug) => String(slug || '').trim()).filter(Boolean)
  return ['/', '/trials', ...new Set(cleaned.map((slug) => `/trials/${slug}`))]
}
