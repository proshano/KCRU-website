import { sendEmail } from '@/lib/email'
import { escapeHtml } from '@/lib/escapeHtml'
import { PUBLISHED_RECORD_FILTER, privateRecordId } from '@/lib/privateRecords'
import {
  normalizeStudyPayload,
  sanitizeString,
  slugify,
  ensureUniqueSlug,
  buildPatchFields,
  buildUnsetFields,
  buildTrialSummaryDoc,
} from '@/lib/studySubmissions'
import { saveStudyContacts, splitTeamContacts } from '@/lib/studyContacts'
import { previousSlugsAfterMove } from '@/lib/studyPagePaths'
import { onePerStudy, studyRecordIds, studyReference } from '@/lib/studyRecords'
import { formatTeamError, validateSiteTeams } from '@/lib/studyTeams'

const SITE_BASE_URL = (process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '')
const MANAGE_BASE_URL = `${SITE_BASE_URL}/trials/manage`

function buildDraftData(payload, studyId) {
  const normalized = normalizeStudyPayload(payload || {})
  return {
    ...normalized,
    id: sanitizeString(studyId),
    studyType: normalized.studyType || '',
    phase: normalized.phase || '',
  }
}

/**
 * The id a study is stored under: the published one, or that of its Studio draft while nothing
 * is published. Returns '' when there is no such study.
 */
export async function resolveStudyId({ writeClient, id }) {
  const records = await writeClient.fetch(
    `*[_type == "trialSummary" && _id in $ids]{ _id }`,
    { ids: studyRecordIds(id) }
  )
  return onePerStudy(records || [])[0]?._id || ''
}

/**
 * Writes a study patch to the published document and, when Studio holds an
 * unpublished draft of it, to that draft too. Otherwise publishing the older
 * draft later would quietly undo an approved change, such as a team's contact
 * email or referral switch. A study that gets a new slug keeps the published one in
 * `previousSlugs`, so its old address leads to the new one. Returns every slug those
 * documents had before, so the caller can refresh the pages there.
 */
export async function applyStudyPatch({ writeClient, studyId, fields, unset = [] }) {
  const { siteTeams, contacts } = splitTeamContacts(fields.siteTeams)
  const baseId = String(studyId).replace(/^drafts\./, '')
  const candidates = [baseId, `drafts.${baseId}`]
  const existing = await writeClient.fetch(
    `*[_type == "trialSummary" && _id in $ids]{ _id, "slug": slug.current, previousSlugs }`,
    { ids: candidates }
  )
  const docs = Array.isArray(existing) ? existing : []
  const targets = docs.length ? docs : [{ _id: studyId }]
  const from = docs.find((doc) => doc._id === baseId)?.slug
  const to = fields.slug?.current
  const moved = Boolean(from && to && from !== to)
  let transaction = saveStudyContacts(writeClient.transaction(), studyId, contacts)
  for (const doc of targets) {
    const values = { ...fields, siteTeams }
    if (moved) values.previousSlugs = previousSlugsAfterMove(doc.previousSlugs, from, to)
    transaction = transaction.patch(doc._id, (patch) => (unset.length ? patch.set(values).unset(unset) : patch.set(values)))
  }
  await transaction.commit({ returnDocuments: false })
  return docs.flatMap((doc) => [doc.slug, ...(doc.previousSlugs || [])])
}

/** Creates a study, with the contacts that are not shown in their private record. Returns its id. */
export async function createStudy({ writeClient, payload, slug }) {
  const { siteTeams, ...study } = buildTrialSummaryDoc(payload, slug)
  const { siteTeams: publicTeams, contacts } = splitTeamContacts(siteTeams)
  const _id = crypto.randomUUID()
  await saveStudyContacts(writeClient.transaction(), _id, contacts)
    .create({ ...study, _id, siteTeams: publicTeams })
    .commit({ returnDocuments: false })
  return _id
}

// A newer submission supersedes the pending one before it, so rejecting the
// newer one would otherwise bury the other team's change with no one told. The
// most recent superseded submission goes back to pending for review.
async function reinstateSupersededSubmission({ rejectedId, writeClient }) {
  const superseded = await writeClient.fetch(
    `*[_type == "studySubmission" && status == "superseded" && supersededBy._ref == $id]
      | order(submittedAt desc)[0]{ _id, submittedAt, "email": submittedBy.email }`,
    { id: rejectedId }
  )
  if (!superseded?._id) return null
  await writeClient
    .patch(superseded._id)
    .set({ status: 'pending' })
    .unset(['supersededAt', 'supersededBy'])
    .commit({ returnDocuments: false })
  return superseded
}

async function upsertDraft({ email, data, writeClient }) {
  const savedAt = new Date().toISOString()
  const title = sanitizeString(data?.title) || 'Untitled study'
  const existing = await writeClient.fetch(
    `*[_type == "studyDraft" && email == $email && ${PUBLISHED_RECORD_FILTER}] | order(savedAt desc)[0]{ _id }`,
    { email }
  )

  if (existing?._id) {
    await writeClient
      .patch(existing._id)
      .set({ savedAt, title, email, data })
      .commit({ returnDocuments: false })
    return
  }

  await writeClient.create({
    _id: privateRecordId('studyDraft'),
    _type: 'studyDraft',
    email,
    savedAt,
    title,
    data,
  })
}

function buildRejectionEmail({ submissionId, title, submittedAt, submittedByEmail }) {
  const cleanedTitle = sanitizeString(title) || 'Untitled study'
  const cleanedSubmitter = sanitizeString(submittedByEmail) || 'Unknown'
  const subject = `Study submission rejected: ${cleanedTitle}`
  const submittedAtLabel = submittedAt ? new Date(submittedAt).toLocaleString() : 'Unknown'
  const safeTitle = escapeHtml(cleanedTitle)
  const safeSubmissionId = escapeHtml(submissionId || 'Unknown')
  const safeSubmittedAt = escapeHtml(submittedAtLabel)
  const safeSubmitter = escapeHtml(cleanedSubmitter)
  const text = [
    'Your study submission was rejected by an admin.',
    '',
    `Submission ID: ${submissionId || 'Unknown'}`,
    `Study title: ${cleanedTitle}`,
    `Submitted at: ${submittedAtLabel}`,
    '',
    'We saved your submission as a draft. To edit and resubmit:',
    `1) Open the Study Manager: ${MANAGE_BASE_URL}`,
    '2) Sign in with your LHSC email and choose "Restore draft".',
  ].join('\n')

  const html = `
    <div style="font-family: system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif; font-size: 14px; color: #111; line-height: 1.5;">
      <p style="margin: 0 0 12px;"><strong>Your study submission was rejected.</strong></p>
      <p style="margin: 0 0 12px; color: #444;">
        <strong>Study title:</strong> ${safeTitle}<br />
        <strong>Submission ID:</strong> ${safeSubmissionId}<br />
        <strong>Submitted at:</strong> ${safeSubmittedAt}<br />
        <strong>Submitted by:</strong> ${safeSubmitter}
      </p>
      <p style="margin: 0 0 12px;">We saved your submission as a draft. Open the Study Manager to edit and resubmit:</p>
      <p style="margin: 0;">
        <a href="${MANAGE_BASE_URL}" style="display: inline-block; padding: 10px 16px; background: #4f46e5; color: #fff; text-decoration: none; border-radius: 6px;">
          Open Study Manager
        </a>
      </p>
      <p style="margin: 12px 0 0; color: #555;">After signing in, choose <strong>Restore draft</strong>.</p>
    </div>
  `

  return { subject, text, html }
}

export async function handleRejectedSubmission({ submission, writeClient }) {
  const submittedByEmail = sanitizeString(submission?.submittedBy?.email)
  if (!submittedByEmail) {
    return { skipped: true, reason: 'missing_submitter_email' }
  }

  const payload = submission?.payload || {}
  const data = buildDraftData(payload, submission?.studyId)
  await upsertDraft({ email: submittedByEmail, data, writeClient })

  const { subject, text, html } = buildRejectionEmail({
    submissionId: submission?._id,
    title: payload?.title,
    submittedAt: submission?.submittedAt,
    submittedByEmail,
  })

  return sendEmail({ to: submittedByEmail, subject, text, html })
}

export async function reviewSubmission({
  submissionId,
  decision,
  sessionEmail,
  sanityFetch,
  writeClient,
}) {
  const submission = await writeClient.fetch(
    `*[_type == "studySubmission" && _id == $id][0]{
      _id,
      status,
      action,
      submittedAt,
      submittedBy,
      payload,
      "studyId": studyRef._ref
    }`,
    { id: submissionId }
  )

  if (!submission?._id) {
    return { ok: false, status: 404, error: 'Submission not found.' }
  }

  if (submission.status !== 'pending') {
    return { ok: false, status: 400, error: 'Submission already reviewed.' }
  }

  if (decision === 'reject') {
    await writeClient
      .patch(submissionId)
      .set({
        status: 'rejected',
        reviewedAt: new Date().toISOString(),
        reviewedBy: sessionEmail,
      })
      .commit({ returnDocuments: false })

    const reinstated = await reinstateSupersededSubmission({ rejectedId: submissionId, writeClient })
    return { ok: true, submission, reinstated }
  }

  if (submission.action === 'update' && submission.studyId) {
    const latestPending = await writeClient.fetch(
      `*[_type == "studySubmission" && status == "pending" && studyRef._ref in $studyIds && ${PUBLISHED_RECORD_FILTER}] | order(submittedAt desc)[0]{ _id }`,
      { studyIds: studyRecordIds(submission.studyId) }
    )
    if (latestPending?._id && latestPending._id !== submissionId) {
      return {
        ok: false,
        status: 409,
        error: 'A newer submission is pending for this study. Approve the most recent submission.',
      }
    }
  }

  if (!['create', 'update'].includes(submission.action)) {
    return { ok: false, status: 400, error: 'Submission action not recognized.' }
  }

  let approvedStudyId = null
  if (submission.action === 'update') {
    approvedStudyId = await resolveStudyId({ writeClient, id: submission.studyId })
    if (!approvedStudyId) {
      return { ok: false, status: 404, error: 'Study not found.' }
    }
  }

  const normalized = normalizeStudyPayload(submission.payload)
  if (!normalized.title) {
    return { ok: false, status: 400, error: 'Submission is missing a study title.' }
  }
  const teamErrors = validateSiteTeams(normalized.siteTeams)
  if (teamErrors.length) {
    return { ok: false, status: 400, error: formatTeamError(teamErrors[0], normalized.siteTeams) }
  }

  let slugValue = null
  let previousSlugs = []
  if (submission.action === 'create') {
    const baseSlug = slugify(normalized.slug || normalized.title)
    if (!baseSlug) {
      return { ok: false, status: 400, error: 'Slug is required to create a study.' }
    }
    slugValue = await ensureUniqueSlug({ baseSlug, sanityFetch })
    approvedStudyId = await createStudy({ writeClient, payload: normalized, slug: slugValue })
  } else {
    if (!submission.studyId) {
      return { ok: false, status: 400, error: 'Submission missing study reference.' }
    }

    const baseSlug = slugify(normalized.slug || normalized.title)
    if (baseSlug) {
      slugValue = await ensureUniqueSlug({
        baseSlug,
        excludeId: approvedStudyId,
        sanityFetch,
      })
    }

    previousSlugs = await applyStudyPatch({
      writeClient,
      studyId: approvedStudyId,
      fields: buildPatchFields(normalized, slugValue),
      unset: buildUnsetFields(),
    })
  }

  const reviewPatch = writeClient.patch(submissionId).set({
    status: 'approved',
    reviewedAt: new Date().toISOString(),
    reviewedBy: sessionEmail,
    studyRef: studyReference(approvedStudyId),
  })
  await reviewPatch.commit({ returnDocuments: false })

  return {
    ok: true,
    submission,
    studyId: approvedStudyId,
    slugs: [slugValue, ...previousSlugs],
    // The change is in the Studio draft. Somebody still has to publish the study there.
    unpublished: approvedStudyId.startsWith('drafts.'),
  }
}
