import { sanityFetch, writeClient } from '@/lib/sanity'
import { sanitizeString } from '@/lib/studySubmissions'
import {
  createAdminTokenSession as storeAdminTokenSession,
  findAdminSession,
} from './adminSessionTokens.js'

const ADMIN_SCOPES = {
  approvals: 'approvals',
  updates: 'updates',
  any: 'any',
}

function normalizeEmailList(list) {
  if (!Array.isArray(list)) return []
  const normalized = list
    .map((email) => sanitizeString(email).toLowerCase())
    .filter(Boolean)
  return Array.from(new Set(normalized))
}

export function normalizeAdminScope(scope) {
  const normalized = sanitizeString(scope).toLowerCase()
  if (normalized === ADMIN_SCOPES.approvals || normalized === 'approval') return ADMIN_SCOPES.approvals
  if (normalized === ADMIN_SCOPES.updates || normalized === 'update') return ADMIN_SCOPES.updates
  if (normalized === ADMIN_SCOPES.any || normalized === 'all') return ADMIN_SCOPES.any
  return ADMIN_SCOPES.any
}

export function getAdminScopeLabel(scope) {
  const normalized = normalizeAdminScope(scope)
  if (normalized === ADMIN_SCOPES.approvals) return 'study approvals'
  if (normalized === ADMIN_SCOPES.updates) return 'study updates'
  return 'admin'
}

async function getAdminLists() {
  const settings = await sanityFetch(`
    *[_type == "siteSettings"][0]{
      "approvalAdmins": studyApprovals.admins,
      "updateAdmins": studyUpdates.admins
    }
  `)
  return {
    approvals: normalizeEmailList(settings?.approvalAdmins),
    updates: normalizeEmailList(settings?.updateAdmins),
  }
}

export async function getAdminEmails(scope = ADMIN_SCOPES.any) {
  const lists = await getAdminLists()
  const normalizedScope = normalizeAdminScope(scope)
  if (normalizedScope === ADMIN_SCOPES.approvals) return lists.approvals
  if (normalizedScope === ADMIN_SCOPES.updates) return lists.updates
  return Array.from(new Set([...lists.approvals, ...lists.updates]))
}

export async function getAdminAccess(email) {
  const normalized = sanitizeString(email).toLowerCase()
  if (!normalized) return { approvals: false, updates: false }
  const lists = await getAdminLists()
  return {
    approvals: lists.approvals.includes(normalized),
    updates: lists.updates.includes(normalized),
  }
}

export async function isAdminEmail(email, scope = ADMIN_SCOPES.any) {
  const normalized = sanitizeString(email).toLowerCase()
  if (!normalized) return false
  const admins = await getAdminEmails(scope)
  return admins.includes(normalized)
}

// The only bearer session is the one behind the link in a study approval email
// (lib/adminSessionTokens.js). It is read with the write client: the record's id
// contains a dot, so only a request with a token can see it, and the live API
// shows a revoked or new session immediately.
export async function getAdminSession(token) {
  if (!writeClient.config().token) return null
  return findAdminSession({ client: writeClient, token: sanitizeString(token) })
}

export async function getScopedAdminSession(token, { scope = ADMIN_SCOPES.any } = {}) {
  const session = await getAdminSession(token)
  if (!session) {
    return { session: null, error: 'Unauthorized', status: 401 }
  }
  const allowed = await isAdminEmail(session.email, scope)
  if (!allowed) {
    return {
      session: null,
      error: `Not authorized for ${getAdminScopeLabel(scope)} access.`,
      status: 403,
    }
  }
  return { session, error: null, status: 200 }
}

export async function createAdminTokenSession({ email, sessionTtlHours }) {
  const normalized = sanitizeString(email).toLowerCase()
  if (!normalized) {
    throw new Error('Email is required.')
  }
  return storeAdminTokenSession({ client: writeClient, email: normalized, sessionTtlHours })
}
