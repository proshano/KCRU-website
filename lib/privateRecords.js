// Records about people (subscribers, contact messages, referrals, study submissions, and the
// forms coordinators have saved for later), and records that hold a staff address: who can sign
// in, where the contact form's messages go, the study contacts that are not shown, and who
// handled a social media post or ran an evaluation.
//
// The dataset is public, so Sanity returns its documents to anyone who asks, except a document
// whose id contains a dot. That one goes only to a request with a token. Every record of these
// types is therefore created with an id from privateRecordId and read with writeClient. The
// other clients (sanityFetch, client, liveClient) carry no token and never find it.
// tests/privateRecords.test.js checks both.
//
// Keep this file free of Node imports: sanity.config.js uses it in the browser.

export const PRIVATE_RECORD_TYPES = [
  'updateSubscriber',
  'contactSubmission',
  'studyReferral',
  'studySubmission',
  'studyDraft',
  'staffSettings',
  'contactRouting',
  'studyContacts',
  'socialPost',
  'socialPostingPrompt',
  'classificationEvalRun',
]

// There is one record of each of these, with the id `<type>.main`.
export const PRIVATE_SINGLETONS = ['staffSettings', 'contactRouting', 'socialPostingPrompt']

// writeClient also returns Studio drafts and release copies. Add this to a query that wants
// only the record itself.
export const PUBLISHED_RECORD_FILTER = '!(_id in path("drafts.**")) && !(_id in path("versions.**"))'

/** An id for a new record, or the private form of an id a record already has. */
export function privateRecordId(type, id = globalThis.crypto.randomUUID()) {
  const prefix = `${type}.`
  return id.startsWith(prefix) ? id : `${prefix}${id}`
}
