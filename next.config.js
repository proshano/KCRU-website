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
