import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const manager = readFileSync(new URL('../app/trials/manage/StudyManagerClient.js', import.meta.url), 'utf8')

test('the Study Manager keeps its confirmation when the list reloads after a save', () => {
  // A plain loadData() clears the messages, and React applies that together with the confirmation
  // set just before it, so the confirmation never reaches the page.
  const save = manager.match(/async function handleSave\([\s\S]*?\n  \}\n/)[0]
  assert.match(save, /setSuccess\([\s\S]*await loadData\(\{ keepMessages: true \}\)/)
})

test('the button at the end of the form has the outcome of a save beside it', () => {
  // The form is several screens long, so nobody at its last button sees the boxes at the top.
  const end = manager.slice(manager.indexOf('>Eligibility Criteria</h3>'), manager.indexOf('</form>'))
  assert.match(end, /type="submit"/)
  assert.match(end, /{conflictNotice}/)
  assert.match(end, /{error && [^\n]*{error}/)
  assert.match(end, /{success && [^\n]*{success}/)
})
