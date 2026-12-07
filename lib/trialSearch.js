/**
 * Normalize text for study search: lowercase, replace punctuation separators
 * with spaces, and collapse repeated whitespace.
 */
export function normalizeTrialSearchText(text) {
  if (!text) return ''
  return String(text)
    .toLowerCase()
    .replace(/[-_./\\:;,()[\]{}'"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Check whether every normalized search token appears in the trial's precomputed
 * search text (falling back to core text fields if an unprojected row is passed).
 */
export function matchesTrialSearch(trial, searchWords = []) {
  if (!Array.isArray(searchWords) || searchWords.length === 0) return true
  const haystack =
    typeof trial?.searchText === 'string'
      ? trial.searchText
      : normalizeTrialSearchText(
          [trial?.title, trial?.nctId, trial?.sponsor || trial?.ctGovData?.sponsor, trial?.laySummary]
            .filter(Boolean)
            .join(' ')
        )
  return searchWords.every((word) => haystack.includes(word))
}
