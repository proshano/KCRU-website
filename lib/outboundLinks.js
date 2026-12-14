// Only for previously shared /go links. New links point to the destination directly.
const OUTBOUND_HOST_ALLOWLIST = [
  'pubmed.ncbi.nlm.nih.gov',
  'doi.org',
  'twitter.com',
  'x.com',
  'linkedin.com',
  'facebook.com',
]

function normalizeHostname(hostname) {
  return String(hostname || '').trim().toLowerCase()
}

function isAllowedHostname(hostname) {
  const normalized = normalizeHostname(hostname)
  if (!normalized) return false
  return OUTBOUND_HOST_ALLOWLIST.some((allowed) =>
    normalized === allowed || normalized.endsWith(`.${allowed}`)
  )
}

export function getAllowedOutboundUrl(rawUrl) {
  const cleaned = String(rawUrl || '').trim()
  if (!cleaned) return null
  let parsed
  try {
    parsed = new URL(cleaned)
  } catch (error) {
    return null
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null
  if (!isAllowedHostname(parsed.hostname)) return null
  return parsed
}
