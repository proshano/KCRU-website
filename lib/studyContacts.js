// The team contacts that are not shown on the website.
//
// Anyone can read a published study, so a contact stays in the study only when its team chose to
// show it (displayPublicly). The others go to a private record (lib/privateRecords.js) with the
// study's id in its own, `studyContacts.<study id>`, where each has the _key of its team.
//
// Keep this file free of server imports: Sanity Studio uses it too.

import { privateRecordId } from './privateRecords.js'
import { publishedStudyId } from './studyRecords.js'

export const STUDY_CONTACTS_TYPE = 'studyContacts'

export function studyContactsId(studyId) {
  return privateRecordId(STUDY_CONTACTS_TYPE, publishedStudyId(studyId))
}

// GROQ for a team's contact, wherever it is kept, inside a projection of a study's siteTeams[].
// The query has to be sent with the token. The last one is a contact that Studio left in a study
// although it is not shown.
export const TEAM_CONTACT = `coalesce(
  select(contact.displayPublicly == true => contact),
  *[_id == "${STUDY_CONTACTS_TYPE}." + string::split(^.^._id, "drafts.")[-1]][0].teams[_key == ^._key][0],
  contact
)`

/** Takes the contacts that are not shown out of a study's `siteTeams`. */
export function splitTeamContacts(teams) {
  const contacts = []
  const siteTeams = teams.map((team) => {
    const { contact, ...rest } = team
    if (!contact || contact.displayPublicly === true) return team
    const { name, role, email, phone } = contact
    if (name || role || email || phone) contacts.push({ _key: team._key, name, role, email, phone })
    return rest
  })
  return { siteTeams, contacts }
}

/** Adds the write of those contacts to the transaction that saves the study. */
export function saveStudyContacts(transaction, studyId, contacts) {
  const _id = studyContactsId(studyId)
  if (!contacts.length) return transaction.delete(_id)
  return transaction.createOrReplace({ _id, _type: STUDY_CONTACTS_TYPE, teams: contacts })
}
