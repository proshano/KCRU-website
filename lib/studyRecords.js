// Studio keeps unpublished edits to a study in a second document, `drafts.<id>`. A read with the
// write token returns it beside the published record, although the two are one study.

export function publishedStudyId(id) {
  return String(id || '').replace(/^drafts\./, '')
}

// Both ids a study can be stored under. One that was never published has only the second, and a
// submission older than studyReference() can refer to it.
export function studyRecordIds(id) {
  const publishedId = publishedStudyId(id)
  return [publishedId, `drafts.${publishedId}`]
}

// The link from a submission to its study, given the id the study is stored under. It always has
// the published id. A link to the draft would stop Studio from publishing the study, because that
// deletes the draft, and Sanity keeps a record that another one refers to. While nothing is
// published the link is weak, because Sanity refuses a strong one to a record that does not exist.
export function studyReference(id) {
  const _ref = publishedStudyId(id)
  return { _type: 'reference', _ref, ...(_ref !== id && { _weak: true }) }
}

// GROQ for the study a submission changes, inside a projection of the submission. `studyRef->`
// finds nothing while the study is only a draft. The query has to be sent with the token.
export const SUBMITTED_STUDY = 'coalesce(studyRef->, *[_id == "drafts." + ^.studyRef._ref][0])'

// One record per study: the published one, or the draft of a study that was never published.
export function onePerStudy(studies) {
  const ids = new Set(studies.map((study) => study._id))
  return studies.filter((study) => {
    const publishedId = publishedStudyId(study._id)
    return study._id === publishedId || !ids.has(publishedId)
  })
}

// The investigators, sites, and therapeutic areas a study form offers. The public pages read
// without a token, so a link to a Studio draft or a release copy shows nothing there.
export function publishedOnly(records) {
  return (records || []).filter((record) => !/^(drafts|versions)\./.test(record._id))
}
