import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

function imports(file) {
  const source = readFileSync(join(ROOT, file), 'utf8')
  return Array.from(source.matchAll(/\b(?:from\s*|import\s*(?:\(\s*)?)['"]([^'"]+)['"]/g), match => match[1])
}

test('publication summary normalization depends only on the category taxonomy', () => {
  assert.deepEqual(imports('lib/publicationSummaryNormalizer.js'), ['./classificationTaxonomy.js'])
})

test('publication display does not pull in the refresh pipeline through shared helpers', () => {
  const refresh = /\/(?:publications|summaries|pubmed|doiAbstract|browserFetch|secondaryPublications|classificationPrompt|classificationBackend|publicationAttribution\w*)\.js$/
  const files = new Set(['lib/publicationsDisplay.js'])
  for (const file of files) {
    for (const specifier of imports(file)) {
      if (!specifier.startsWith('.') && !specifier.startsWith('@/')) continue
      const path = specifier.startsWith('@/') ? specifier.slice(2) : join(dirname(file), specifier)
      const dependency = path.endsWith('.js') ? path : `${path}.js`
      assert.doesNotMatch(dependency, refresh, `${file} imports ${dependency}`)
      files.add(dependency)
    }
  }
  assert.ok(files.has('lib/publicationSummaryNormalizer.js'))
})

test('public pages read publications through the display module', () => {
  for (const file of [
    'app/page.js',
    'app/publications/page.js',
    'app/team/[slug]/page.js',
    'app/year-in-review/page.js',
    'app/year-in-review/[year]/page.js',
  ]) {
    const modules = imports(file)
    assert.ok(modules.some(name => /\/lib\/publicationsDisplay(?:\.js)?$/.test(name)), file)
    assert.ok(!modules.some(name => /\/lib\/publications(?:\.js)?$/.test(name)), file)
  }
})
