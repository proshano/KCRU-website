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

// Index immutable list rows on the first search. A refreshed row gets a new
// entry even when its study ID hasn't changed, and old rows can be collected.
const searchTextByTrial = new WeakMap()

function getTrialSearchText(trial) {
  if (!trial || typeof trial !== 'object') return ''
  if (typeof trial.searchText === 'string') return trial.searchText
  const cached = searchTextByTrial.get(trial)
  if (cached !== undefined) return cached

  const fields = [
    trial.title,
    trial.nctId,
    trial.sponsor || trial.ctGovData?.sponsor,
    trial.laySummary,
    ...(trial.investigators || []).flatMap((pi) => [pi.name, pi.siteName]),
    ...(trial.locations || []),
    ...(trial.therapeuticLabels || []),
    ...(trial.therapeuticAliases || []),
  ]
  const text = normalizeTrialSearchText(fields.filter(Boolean).join(' '))
  searchTextByTrial.set(trial, text)
  return text
}

export function matchesTrialSearch(trial, searchWords = []) {
  if (!Array.isArray(searchWords) || searchWords.length === 0) return true
  const haystack = getTrialSearchText(trial)
  return searchWords.every((word) => haystack.includes(word))
}
