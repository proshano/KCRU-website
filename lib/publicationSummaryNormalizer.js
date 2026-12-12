import { enforceCanonicalCategories } from './classificationTaxonomy.js'

function normalizeForCompare(s) {
  return (s || '')
    .toString()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

export function limitSentences(text, maxSentences = 3) {
  const t = (text || '').toString().trim()
  if (!t) return ''
  const matches = t.match(/[^.!?]+[.!?]+(\s+|$)/g)
  if (!matches || matches.length <= maxSentences) return t
  return matches.slice(0, maxSentences).join('').trim()
}

export function sanitizeSummary(title, raw, options = {}) {
  if (!raw) return null
  const maxSentences = Number.isFinite(options.maxSentences) ? options.maxSentences : 3

  let s = String(raw).replace(/\r\n/g, '\n').trim()

  // Strip code fence markers but keep content.
  s = s.replace(/```[a-zA-Z0-9_-]*\n?/g, '').replace(/```/g, '')

  // Remove common markdown emphasis markers.
  s = s.replace(/\*\*(.*?)\*\*/g, '$1').replace(/__(.*?)__/g, '$1').replace(/`([^`]+)`/g, '$1')

  if (/^\s*\{/.test(s)) {
    const summaryFromJson = pickSummaryField(extractSummaryObject(s))
    if (!summaryFromJson || summaryFromJson === s) return null
    s = String(summaryFromJson).replace(/\r\n/g, '\n').trim()
  }

  // IMPORTANT: Strip any trailing JSON objects that the LLM may have appended.
  // This handles cases where the summary field contains: "Summary text here. { \"topics\": [...] }"
  const jsonStart = s.indexOf('{')
  if (jsonStart > 20) {
    // Check if what follows looks like classification JSON
    const possibleJson = s.slice(jsonStart)
    if (/^\s*\{\s*["']?(topics|study_design|methodological_focus|exclude)["']?\s*:/i.test(possibleJson)) {
      s = s.slice(0, jsonStart).trim()
    }
  }

  const normTitle = normalizeForCompare(title)
  let lines = s.split('\n').map(l => l.trim()).filter(Boolean)

  // Drop standalone headings / labels / pure-title lines.
  lines = lines.filter((line) => {
    if (/^#{1,6}\s+/.test(line)) return false
    if (/^title\s*:\s*/i.test(line)) return false
    const nl = normalizeForCompare(line.replace(/^#{1,6}\s+/, ''))
    if (normTitle && nl === normTitle) return false
    return true
  })

  s = lines.join(' ').trim()

  // Remove any leading heading markers or bullet markers left inline.
  s = s.replace(/^#{1,6}\s+/, '')
  s = s.replace(/^[-*•]\s+/, '')
  s = s.replace(/^(?:\*\*|__)?\s*title\s*(?:\*\*|__)?\s*:\s*/i, '')
  // Remove common LLM prefixes like "Lay Summary:", "Summary:", etc.
  s = s.replace(/^(?:\*\*|__)?\s*(?:lay\s+)?summary\s*(?:\*\*|__)?\s*:\s*/i, '')

  // If it still starts with the title, remove that prefix only when clearly labeled.
  const sHeadNorm = normalizeForCompare(s.slice(0, 240))
  if (normTitle && sHeadNorm.startsWith(normTitle)) {
    try {
      const escaped = String(title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      s = s.replace(new RegExp(`^\\s*${escaped}\\s*[:\\-–—]\\s*`, 'i'), '').trim()
    } catch {
      // ignore title-regex failures; best-effort only
    }
  }

  s = s.replace(/\s+/g, ' ').trim()
  s = limitSentences(s, maxSentences)

  if (!s || s.length < 20) return null
  return s
}

export function normalizePublicationLaySummary(title, raw, options = {}) {
  return sanitizeSummary(title, raw, options)
}

export function normalizePublicationSummaryPayload(title, raw, options = {}) {
  const summary = sanitizeSummary(title, raw, options)
  const obj = extractSummaryObject(raw)
  const payloadObj = pickSummaryPayloadObject(obj)
  const classification = parseClassification(payloadObj)
  return {
    summary,
    topics: classification.topics,
    studyDesign: classification.studyDesign,
    methodologicalFocus: classification.methodologicalFocus,
    exclude: classification.exclude,
  }
}

export function stripCodeFences(text) {
  if (!text) return ''
  const s = String(text).trim()
  // Remove leading/trailing fenced blocks (```json ... ```)
  return s
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```$/i, '')
    .trim()
}

function extractJsonStringField(text, fieldName) {
  const s = stripCodeFences(text)
  const marker = new RegExp(`"${fieldName}"\\s*:\\s*"`, 'i')
  const match = marker.exec(s)
  if (!match) return null

  const start = match.index + match[0].length
  let escaped = false
  let raw = ''

  for (let i = start; i < s.length; i += 1) {
    const ch = s[i]
    if (escaped) {
      raw += `\\${ch}`
      escaped = false
      continue
    }
    if (ch === '\\') {
      escaped = true
      continue
    }
    if (ch === '"') {
      try {
        return JSON.parse(`"${raw}"`)
      } catch {
        return raw.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\')
      }
    }
    raw += ch
  }

  return null
}

export function extractFirstJsonObject(text) {
  const s = stripCodeFences(text)
  const start = s.indexOf('{')
  if (start === -1) return null

  let depth = 0
  let inString = false
  let escape = false

  for (let i = start; i < s.length; i += 1) {
    const ch = s[i]
    if (inString) {
      if (escape) {
        escape = false
      } else if (ch === '\\') {
        escape = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }

    if (ch === '"') {
      inString = true
      continue
    }
    if (ch === '{') depth += 1
    if (ch === '}') depth -= 1

    if (depth === 0) {
      const candidate = s.slice(start, i + 1).trim()
      if (!candidate) return null
      try {
        return JSON.parse(candidate)
      } catch {
        return null
      }
    }
  }

  return null
}

export function extractSummaryObject(text) {
  const obj = extractFirstJsonObject(text)
  if (obj) return obj

  const summary = extractJsonStringField(text, 'summary')
  return summary ? { summary } : null
}

export function pickSummaryField(obj, depth = 0) {
  if (!obj) return null
  if (typeof obj.summary === 'string') {
    if (depth < 2 && /^\s*[{`]/.test(obj.summary)) {
      const nested = pickSummaryField(extractSummaryObject(obj.summary), depth + 1)
      if (nested) return nested
    }
    return obj.summary
  }
  if (Array.isArray(obj.summary)) return obj.summary.filter(Boolean).join(' ')
  if (obj.data && typeof obj.data.summary === 'string') {
    return pickSummaryField(obj.data, depth + 1)
  }
  return null
}

export function pickSummaryPayloadObject(obj, depth = 0) {
  if (!obj || depth >= 2) return obj
  if (typeof obj.summary === 'string' && /^\s*[{`]/.test(obj.summary)) {
    const nested = extractSummaryObject(obj.summary)
    if (nested) return pickSummaryPayloadObject(nested, depth + 1)
  }
  if (obj.data && typeof obj.data === 'object') {
    return pickSummaryPayloadObject(obj.data, depth + 1)
  }
  return obj
}

function pickArrayField(obj, key) {
  if (!obj) return []
  const raw = obj[key] ?? obj[key?.toLowerCase?.()] ?? obj[key?.toUpperCase?.()]
  const arr = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,;]\s*/) : []
  return arr
    .map(v => (typeof v === 'string' ? v.trim() : ''))
    .filter(Boolean)
}

export function parseClassification(obj) {
  if (!obj) {
    return { topics: [], studyDesign: [], methodologicalFocus: [], exclude: false }
  }
  // Handle exclude carefully - LLM may return string "false" which is truthy
  let exclude = false
  if (obj.exclude === true || obj.exclude === 'true') {
    exclude = true
  }
  const raw = {
    topics: pickArrayField(obj, 'topics'),
    studyDesign: pickArrayField(obj, 'study_design'),
    methodologicalFocus: pickArrayField(obj, 'methodological_focus'),
    exclude
  }
  // Enforce canonical categories to fix LLM misclassifications
  return enforceCanonicalCategories(raw)
}
