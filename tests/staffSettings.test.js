import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { evaluate, parse } from 'groq-js'

import { STAFF_SETTINGS_ID, UPDATE_EMAIL_TESTING, patchStaffSettings } from '../lib/staffSettings.js'

const main = { _id: STAFF_SETTINGS_ID, testRecipients: ['tester@example.org'] }
const draft = { ...main, _id: `drafts.${STAFF_SETTINGS_ID}` }

function createClient(dataset) {
  return {
    async fetch(query, params) {
      return (await evaluate(parse(query, { params }), { dataset, params })).get()
    },
  }
}

// Returns what each document is set to.
async function change(dataset, fields) {
  const written = {}
  const transaction = { patch: (id, build) => build({ set: (values) => (written[id] = values) }) }
  await patchStaffSettings(createClient(dataset), transaction, fields)
  return written
}

test('a change goes to the record and to its Studio draft', async () => {
  const fields = { testRecipients: [] }
  assert.deepEqual(await change([main], fields), { [main._id]: fields })
  assert.deepEqual(await change([draft, main], fields), { [main._id]: fields, [draft._id]: fields })
  // Nothing reads a draft, so a change to it alone would be lost.
  await assert.rejects(change([draft], fields), /Publish it in Sanity Studio first/)
})

test('test mode comes from Site Settings, and its recipients from the private record', async () => {
  const settings = { _id: 'settings', _type: 'siteSettings', updateEmailTesting: { enabled: true, recipients: ['old@example.org'] } }
  const read = (dataset) => createClient(dataset).fetch(`*[_type == "siteSettings"][0]{ ${UPDATE_EMAIL_TESTING} }`)

  assert.deepEqual(await read([settings, main]), { updateEmailTesting: { enabled: true, recipients: main.testRecipients } })
  assert.deepEqual(await read([settings]), { updateEmailTesting: { enabled: true, recipients: null } })
})

test('Site Settings, which anyone can read, has no field for a staff address or the password', () => {
  const schema = readFileSync(new URL('../sanity/schemas/siteSettings.js', import.meta.url), 'utf8')
  for (const name of ['admins', 'coordinatorEmails', 'approverEmails', 'recipients', 'pilotRecipients', 'replyToEmail', 'password', 'backendUpdatedBy']) {
    assert.ok(!schema.includes(`name: '${name}'`), name)
  }
})
