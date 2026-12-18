import { NextResponse } from 'next/server'
import { getAdminAccess, getScopedAdminSession } from '@/lib/adminSessions'
import { getSessionAccess, hasRequiredAccess } from '@/lib/authAccess'
import { buildCorsHeaders, extractBearerToken } from '@/lib/httpUtils'
import { resolveSanityReadToken } from '@/lib/sanityReadAccess'

const CORS_HEADERS = buildCorsHeaders('GET, OPTIONS')

// Whether this deployment reads Sanity with the read token. An admin can check it
// here before the dataset is made private; nothing else shows it, because pages
// look the same with or without the token while the dataset is public.
function datasetReadToken() {
  return Boolean(resolveSanityReadToken())
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS })
}

export async function GET(request) {
  const sessionAccess = await getSessionAccess()
  if (sessionAccess) {
    if (!hasRequiredAccess(sessionAccess.access, { admin: true })) {
      return NextResponse.json(
        { ok: false, error: 'Not authorized for admin access.' },
        { status: 403, headers: CORS_HEADERS }
      )
    }
    return NextResponse.json(
      {
        ok: true,
        email: sessionAccess.email,
        access: {
          approvals: Boolean(sessionAccess.access.approvals),
          updates: Boolean(sessionAccess.access.updates),
        },
        datasetReadToken: datasetReadToken(),
      },
      { headers: CORS_HEADERS }
    )
  }

  const token = extractBearerToken(request)
  const { session, error, status } = await getScopedAdminSession(token, { scope: 'any' })
  if (!session) {
    return NextResponse.json({ ok: false, error }, { status, headers: CORS_HEADERS })
  }

  const access = await getAdminAccess(session.email)
  return NextResponse.json(
    { ok: true, email: session.email, access, datasetReadToken: datasetReadToken() },
    { headers: CORS_HEADERS }
  )
}

export const dynamic = 'force-dynamic'
