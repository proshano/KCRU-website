import { cookies, headers } from 'next/headers'
import AuthButtons from '@/app/components/AuthButtons'
import AuthSessionProvider from '@/app/components/AuthSessionProvider'
import { describeSignInError } from '@/lib/signInErrors'

const DEFAULT_CALLBACK = '/'

function resolveCallbackUrl(value, requestHeaders) {
  if (typeof value === 'string') {
    if (value.startsWith('/') && !value.startsWith('//')) {
      return value === '/login' ? DEFAULT_CALLBACK : value
    }
    try {
      const url = new URL(value)
      const host = typeof requestHeaders?.get === 'function' ? requestHeaders.get('host') : null
      if (host && url.host === host) {
        const path = `${url.pathname}${url.search}${url.hash}` || DEFAULT_CALLBACK
        return path === '/login' ? DEFAULT_CALLBACK : path
      }
      const nextAuthUrl = process.env.NEXTAUTH_URL
      if (nextAuthUrl) {
        const baseUrl = new URL(nextAuthUrl)
        if (url.origin === baseUrl.origin) {
          const path = `${url.pathname}${url.search}${url.hash}` || DEFAULT_CALLBACK
          return path === '/login' ? DEFAULT_CALLBACK : path
        }
      }
    } catch {
      return ''
    }
  }
  return ''
}

export default async function LoginPage({ searchParams }) {
  const [params, requestHeaders, cookieStore] = await Promise.all([searchParams, headers(), cookies()])
  const referer = typeof requestHeaders?.get === 'function' ? requestHeaders.get('referer') : null
  // After a refusal NextAuth leaves the page the person was heading for out of the address, but
  // still has it in this cookie (the prefix is added on https).
  const savedCallback = params?.error
    ? cookieStore.get('__Secure-next-auth.callback-url') || cookieStore.get('next-auth.callback-url')
    : null
  const callbackUrl =
    resolveCallbackUrl(params?.callbackUrl, requestHeaders) ||
    resolveCallbackUrl(savedCallback?.value, requestHeaders) ||
    resolveCallbackUrl(referer, requestHeaders) ||
    DEFAULT_CALLBACK
  const errorMessage = describeSignInError(params?.error)

  return (
    <AuthSessionProvider>
      <div className="mx-auto max-w-2xl px-6 py-16">
        <h1 className="text-3xl font-semibold text-[#333]">Sign in</h1>
        <p className="mt-4 text-base text-[#555]">
          Use your LHSC or St. Joseph&apos;s account to access coordinator and admin tools.
        </p>
        {errorMessage && (
          <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {errorMessage}
          </p>
        )}
        <div className="mt-6">
          <AuthButtons signInCallbackUrl={callbackUrl} signOutCallbackUrl="/" />
        </div>
      </div>
    </AuthSessionProvider>
  )
}
