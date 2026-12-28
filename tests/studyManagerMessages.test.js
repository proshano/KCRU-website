import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('the Study Manager keeps its confirmation when the list reloads after a save', () => {
  // A plain loadData() clears the messages, and React applies that together with the confirmation
  // set just before it, so the confirmation never reaches the page.
  const manager = readFileSync(new URL('../app/trials/manage/StudyManagerClient.js', import.meta.url), 'utf8')
  const save = manager.match(/async function handleSave\([\s\S]*?\n  \}\n/)[0]
  assert.match(save, /setSuccess\([\s\S]*await loadData\(\{ keepMessages: true \}\)/)
})
