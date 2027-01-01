// What staff keep for running the site and nobody else should read: who can sign in, who gets
// the notification emails, the reply address, the test lists, and the maintenance password.
//
// Anyone can read the Site Settings document, so these live in one private record
// (lib/privateRecords.js). Read them with writeClient. The other clients carry no token and get
// nothing back, without an error. The switches that go with them (test mode, pilot mode,
// maintenance mode) stay in Site Settings.
//
// Keep this file free of server imports: the admin pages and Sanity Studio use it too.

import { PUBLISHED_RECORD_FILTER, privateRecordId } from './privateRecords.js'

export const STAFF_SETTINGS_TYPE = 'staffSettings'
export const STAFF_SETTINGS_ID = privateRecordId(STAFF_SETTINGS_TYPE, 'main')

// GROQ for the published Site Settings. writeClient also returns their Studio draft.
export const SITE_SETTINGS = `*[_type == "siteSettings" && ${PUBLISHED_RECORD_FILTER}][0]`

/** GROQ for one of the staff settings, to use in any query that is sent with the token. */
export function staffSetting(field) {
  return `*[_id == "${STAFF_SETTINGS_ID}"][0].${field}`
}

// GROQ for a projection of Site Settings: the switch for test mode, and who gets the test emails.
export const UPDATE_EMAIL_TESTING = `"updateEmailTesting": {
  "enabled": updateEmailTesting.enabled,
  "recipients": ${staffSetting('testRecipients')}
}`

/**
 * Adds a change of the staff settings to a transaction, for the record and for its Studio draft
 * when there is one. Publishing an older draft would otherwise undo the change.
 */
export async function patchStaffSettings(client, transaction, fields) {
  const ids = await client.fetch('*[_id in $ids]._id', { ids: [STAFF_SETTINGS_ID, `drafts.${STAFF_SETTINGS_ID}`] })
  if (!ids?.includes(STAFF_SETTINGS_ID)) {
    throw new Error('Staff Settings has not been created yet. Publish it in Sanity Studio first.')
  }
  for (const id of ids) transaction.patch(id, (patch) => patch.set(fields))
}
