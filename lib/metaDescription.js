/**
 * Page descriptions for search results, link previews, and the Markdown pages. They are shown
 * as they are, so a long text ends at the last whole word that fits.
 */
export function normalizeDescription(text, maxLength = 160) {
  if (!text) return ''
  const normalized = String(text).replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLength) return normalized

  const room = Math.max(0, maxLength - 3)
  // Looking one character past the limit shows whether the last word is complete.
  const wordEnd = normalized.slice(0, room + 1).lastIndexOf(' ')
  const kept = normalized.slice(0, wordEnd > 0 ? wordEnd : room)
  return `${kept.replace(/[\s,;:.(–—-]+$/, '')}...`
}

/**
 * The text to describe a study or a profile with. The SEO refresh stores a description for each,
 * but it is usually the start of the page's own text (source "fallback"), already cut to 160
 * characters, so the page's text is used in its place. Only when that text is missing or very
 * short does the AI model write one (source "llm"), and then it comes first.
 */
export function descriptionText(seo, ownText) {
  if (seo?.source === 'llm' && seo.description) return seo.description
  return ownText || seo?.description || ''
}
