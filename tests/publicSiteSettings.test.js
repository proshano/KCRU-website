import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

const STAFF_PAGE_PREFIXES = [
  'app/admin/',
  'app/trials/manage/',
  'app/trials/approvals/',
  'app/updates/admin/',
  'app/publications/reclassify/',
]

const PUBLIC_ROUTE_FILES = [
  'app/layout.js',
  'app/sitemap.js',
  'app/llms.txt/route.js',
  'app/markdown/[...path]/route.js',
  'app/publications/feed.xml/route.js',
  'app/api/contact/route.js',
  'app/api/updates/subscribe/route.js',
]

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(js|jsx|ts|tsx)$/.test(name) ? [path] : []
  })
}

function isStaffPage(relPath) {
  return STAFF_PAGE_PREFIXES.some((prefix) => relPath.startsWith(prefix))
}

function extractQueryBody(source, queryName) {
  const match = source.match(new RegExp(`${queryName}:\\s*\`([\\s\\S]*?)\``))
  assert.ok(match, `expected lib/sanity.js to define queries.${queryName}`)
  return match[1]
}

test('public pages and public routes use queries.publicSiteSettings instead of queries.siteSettings', () => {
  const publicPages = sourceFiles(join(ROOT, 'app'))
    .map((file) => relative(ROOT, file).replace(/\\/g, '/'))
    .filter((rel) => /(?:^|\/)page\.(js|jsx|ts|tsx)$/.test(rel) && !isStaffPage(rel))

  const filesToCheck = Array.from(new Set([...publicPages, ...PUBLIC_ROUTE_FILES])).sort()
  assert.ok(filesToCheck.length >= 20, 'expected to scan public pages and routes')

  const violations = []
  for (const rel of filesToCheck) {
    const source = readFileSync(join(ROOT, rel), 'utf8')
    if (/\bqueries\.siteSettings\b/.test(source)) {
      violations.push(rel)
    }
  }

  assert.deepEqual(
    violations,
    [],
    `public files must use queries.publicSiteSettings so React cache() deduplicates with app/layout.js: ${violations.join(', ')}`
  )
})

test('queries.publicSiteSettings excludes LLM prompt and digest config fields while keeping public keys', () => {
  const sanitySource = readFileSync(join(ROOT, 'lib/sanity.js'), 'utf8')
  const queryBody = extractQueryBody(sanitySource, 'publicSiteSettings')

  for (const forbidden of [
    'llmSystemPrompt',
    'trialSummarySystemPrompt',
    'llmClassificationPrompt',
    'journalGroups',
    'opportunitySources',
  ]) {
    assert.equal(
      new RegExp(`\\b${forbidden}\\b`).test(queryBody),
      false,
      `publicSiteSettings must not project ${forbidden}`
    )
  }

  for (const required of [
    'unitName',
    'seo',
    'affiliations',
    'researchDigest',
    'trialMatchingAssistant',
    'altmetric',
    'contactEmail',
    'socialLinks',
  ]) {
    assert.equal(
      new RegExp(`\\b${required}\\b`).test(queryBody),
      true,
      `publicSiteSettings must project ${required}`
    )
  }
})

test('lib/trialMatchApi.js uses lean queries.trialMatchingSettings instead of queries.siteSettings', () => {
  const apiSource = readFileSync(join(ROOT, 'lib/trialMatchApi.js'), 'utf8')
  assert.equal(/\bqueries\.trialMatchingSettings\b/.test(apiSource), true)
  assert.equal(/\bqueries\.siteSettings\b/.test(apiSource), false)

  const sanitySource = readFileSync(join(ROOT, 'lib/sanity.js'), 'utf8')
  const queryBody = extractQueryBody(sanitySource, 'trialMatchingSettings')
  for (const required of [
    'llmProvider',
    'llmModel',
    'trialSummaryLlmProvider',
    'trialSummaryLlmModel',
    'trialMatchingAssistant',
  ]) {
    assert.equal(new RegExp(`\\b${required}\\b`).test(queryBody), true, `trialMatchingSettings must project ${required}`)
  }
  for (const forbidden of ['llmSystemPrompt', 'trialSummarySystemPrompt', 'llmClassificationPrompt']) {
    assert.equal(new RegExp(`\\b${forbidden}\\b`).test(queryBody), false, `trialMatchingSettings must not project ${forbidden}`)
  }
})
