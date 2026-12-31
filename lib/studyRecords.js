// Studio keeps unpublished edits to a study in a second document, `drafts.<id>`. A read with the
// write token returns it beside the published record, although the two are one study.

export function publishedStudyId(id) {
  return String(id || '').replace(/^drafts\./, '')
}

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
