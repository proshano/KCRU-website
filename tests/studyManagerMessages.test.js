import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const manager = readFileSync(new URL('../app/trials/manage/StudyManagerClient.js', import.meta.url), 'utf8')
const approvalList = readFileSync(new URL('../app/trials/approvals/ApprovalClient.js', import.meta.url), 'utf8')
const approvalEditor = readFileSync(new URL('../app/trials/approvals/edit/ApprovalEditClient.js', import.meta.url), 'utf8')

test('the Study Manager keeps its confirmation when the list reloads after a save', () => {
  // A plain loadData() clears the messages, and React applies that together with the confirmation
  // set just before it, so the confirmation never reaches the page.
  const save = manager.match(/async function handleSave\([\s\S]*?\n  \}\n/)[0]
  assert.match(save, /setSuccess\([\s\S]*await loadData\(\{ keepMessages: true \}\)/)
})

test('the approvals page says when an approved study still has to be published, and keeps saying it', () => {
  const decide = approvalList.match(/async function handleDecision\([\s\S]*?\n  \}\n/)[0]
  assert.match(decide, /data\?\.unpublished\s+\? ' The study is not on the website yet\. Publish it in Sanity Studio/)
  assert.match(decide, /setSuccess\(`[^`]*\${unpublishedNote}`\)[\s\S]*loadSubmissions\(token, \{ keepMessages: true \}\)/)
})

test('the button at the end of each form has the outcome of a save beside it', () => {
  // The forms are several screens long, so nobody at the last button sees the boxes at the top.
  for (const page of [manager, approvalEditor]) {
    const end = page.slice(page.search(/>Eligibility Criteria<\/h\d>/), page.indexOf('</form>'))
    assert.match(end, /type="submit"/)
    assert.match(end, /{error && [^\n]*{error}/)
    assert.match(end, /{success && [^\n]*{success}/)
    if (page === manager) assert.match(end, /{conflictNotice}/)
  }
})

test('the button at the start of the Study Manager form has the outcome below it on narrow screens', () => {
  // The study list comes between the Access box and the form until the grid puts the two side by
  // side. From there on the box is in view, and a second copy would show the message twice.
  const start = manager.slice(manager.indexOf('<form ref={formRef}'), manager.indexOf('NCT ID (start here)'))
  assert.match(manager, /grid-cols-1 xl:grid-cols-/)
  assert.match(start, /type="submit"[\s\S]*{outcomeNotice && <div className="xl:hidden">{outcomeNotice}<\/div>}/)
})

test('a duplicate NCT ID scrolls back to the form, because it shortens the list above it', () => {
  const show = manager.match(/function showDuplicate\([\s\S]*?\n  }\n/)[0]
  assert.match(show, /setSearch\([\s\S]*setFormScrollRequest\(/)
})
