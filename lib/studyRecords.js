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
