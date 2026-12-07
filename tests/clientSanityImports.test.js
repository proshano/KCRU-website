import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(js|jsx|ts|tsx)$/.test(name) ? [path] : []
  })
}

function isClientModule(source) {
  return /^\s*['"]use client['"]\s*;?/m.test(source.slice(0, 200))
}

const FORBIDDEN_CLIENT_IMPORTS = [
  /from\s+['"]@\/lib\/sanity(?:\/[^'"]*)?['"]/,
  /from\s+['"]\.\.?\/[^'"]*sanity(?:\.js)?['"]/,
  /from\s+['"]@sanity\/client['"]/,
  /from\s+['"]@sanity\/image-url['"]/,
  /from\s+['"]@\/lib\/trialListView(?:\.js)?['"]/,
]

test('client components never import lib/sanity or @sanity/client into browser bundles', () => {
  const clientFiles = [...sourceFiles(join(ROOT, 'app')), ...sourceFiles(join(ROOT, 'lib'))].filter((file) =>
    isClientModule(readFileSync(file, 'utf8'))
  )

  assert.ok(clientFiles.length >= 10, 'expected to scan client components')

  const violations = []
  for (const file of clientFiles) {
    const source = readFileSync(file, 'utf8')
    for (const pattern of FORBIDDEN_CLIENT_IMPORTS) {
      if (pattern.test(source)) {
        violations.push(`${relative(ROOT, file)} matches ${pattern}`)
      }
    }
  }

  assert.deepEqual(violations, [])
})
