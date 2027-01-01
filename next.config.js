import path from 'path'
import { fileURLToPath } from 'url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ['puppeteer-core', '@sparticuz/chromium-min'],
  turbopack: {
    root: __dirname
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'cdn.sanity.io'
      }
    ]
  },
  async headers() {
    // These must stay crawlable so search engines see noindex, including on
    // the Study Manager's redirect to /login and old outbound redirects.
    return ['/trials/manage', '/login', '/go'].map(source => ({
      source,
      headers: [{ key: 'X-Robots-Tag', value: 'noindex' }]
    }))
  },
  async redirects() {
    // When a study's old address is not cached yet, Next.js sends the redirect's `location` header
    // twice (https://github.com/vercel/next.js/issues/82117). Some hosts join the two, and the
    // visitor is sent to "/trials/new-address, /trials/new-address". Remove this rule when the bug
    // is fixed.
    return [
      {
        source: '/trials/:slug([a-z0-9-]+),:repeated(.*)',
        destination: '/trials/:slug',
        permanent: true
      }
    ]
  },
  async rewrites() {
    return [
      {
        source: '/:path*.md',
        destination: '/markdown/:path*'
      }
    ]
  }
}

export default nextConfig
