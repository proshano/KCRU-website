import assert from 'node:assert/strict'
import test from 'node:test'
import { descriptionText, normalizeDescription } from '../lib/metaDescription.js'

test('a description that fits is kept whole, with its white space tidied', () => {
  assert.equal(normalizeDescription('  A trial of\n two   fluids. '), 'A trial of two fluids.')
  assert.equal(normalizeDescription('a'.repeat(160)), 'a'.repeat(160))
  assert.equal(normalizeDescription(''), '')
  assert.equal(normalizeDescription(null), '')
})

test('a long description ends at a whole word within the limit', () => {
  const text = 'This study compares cooler and warmer dialysate in people who receive hemodialysis. '.repeat(4)
  const words = new Set(text.split(/\s+/))
  for (let limit = 30; limit <= 200; limit += 1) {
    const result = normalizeDescription(text, limit)
    assert.ok(result.length <= limit, `${limit}: ${result}`)
    assert.match(result, /\w\.\.\.$/)
    const lastWord = result.slice(0, -3).split(' ').at(-1)
    assert.ok(words.has(lastWord) || words.has(`${lastWord}.`), `${limit}: ends in "${lastWord}"`)
  }
})

test('a last word that just fits stays, and punctuation does not run into the dots', () => {
  assert.equal(normalizeDescription('kidney function over time', 18), 'kidney function...')
  assert.equal(normalizeDescription('kidney function over time', 17), 'kidney...')
  assert.equal(normalizeDescription('Dialysis, and then more of it', 14), 'Dialysis...')
  assert.equal(normalizeDescription('x'.repeat(40), 20), `${'x'.repeat(17)}...`)
})

test('a page is described with its own text unless the AI model wrote a description', () => {
  const ownText = 'The whole lay summary, from its first word to its last.'
  const cut = { source: 'fallback', description: 'The whole lay summ...' }
  const written = { source: 'llm', description: 'A description written for a short summary.' }
  assert.equal(descriptionText(cut, ownText), ownText)
  assert.equal(descriptionText(written, ownText), written.description)
  assert.equal(descriptionText(cut, ''), cut.description)
  assert.equal(descriptionText(null, ownText), ownText)
  assert.equal(descriptionText(undefined, undefined), '')
})
