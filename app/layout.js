import Image from 'next/image'
import Link from 'next/link'
import { Plus_Jakarta_Sans } from 'next/font/google'
import { sanityFetch, queries } from '@/lib/sanity'
import { buildOpenGraph, buildOpenGraphImage, buildTwitterMetadata, getMetadataBase, getSiteBaseUrl, normalizeDescription, resolveSiteDescription, resolveSiteTitle } from '@/lib/seo'
import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'
import JsonLd from './components/JsonLd'
import TrialAssistantWidget from './components/TrialAssistantWidget'
import './globals.css'
import { isResearchDigestPublicEnabled } from '@/lib/researchDigestPublic'
import { isTrialMatchingAssistantEnabled } from '@/lib/trialMatchingSettings'

// Self-hosted through next/font: the font files are served from this origin with a
// preload hint instead of a render-blocking @import chain through Google Fonts. The
// weights are the ones the stylesheet used to request; globals.css and tailwind.config.js
// read the family from the CSS variable.
const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700'],
  display: 'swap',
  variable: '--font-plus-jakarta-sans',
})

function collectTopicKeywords(settings) {
  const baseTopics = Array.isArray(settings?.seo?.llmTopics) ? settings.seo.llmTopics : []
  const publicationTopics = Array.isArray(settings?.seo?.publicationTopics) ? settings.seo.publicationTopics : []
  const seen = new Set()
  const out = []

  const addTopic = (value) => {
    const cleaned = String(value || '').replace(/\s+/g, ' ').trim()
    if (!cleaned) return
    const key = cleaned.toLowerCase()
    if (seen.has(key)) return
    seen.add(key)
    out.push(cleaned)
  }

  baseTopics.forEach(addTopic)
  publicationTopics.forEach(addTopic)
  return out
}

export async function generateMetadata() {
  const settingsRaw = await sanityFetch(queries.publicSiteSettings)
  const settings = settingsRaw || {}
  const siteTitle = resolveSiteTitle(settings)
  const siteDescription = normalizeDescription(resolveSiteDescription(settings))
  const keywords = collectTopicKeywords(settings)

  return {
    metadataBase: getMetadataBase(),
    title: {
      default: siteTitle,
      template: `%s | ${siteTitle}`
    },
    description: siteDescription,
    keywords: keywords.length ? keywords : undefined,
    openGraph: buildOpenGraph({
      settings,
      title: siteTitle,
      description: siteDescription,
      path: '/'
    }),
    twitter: buildTwitterMetadata({
      settings,
      title: siteTitle,
      description: siteDescription
    })
  }
}

// Keep two balanced rows on phones, including when the digest is enabled.
const navRows = [
  [
    { href: '/', label: 'Home' },
    { href: '/trials', label: 'Studies' },
    { href: '/team', label: 'Team' },
    { href: '/publications', label: 'Publications' },
  ],
  [
    { href: '/training', label: 'Research training' },
    { href: '/research-digest', label: 'Digest', researchDigestOnly: true },
    { href: '/updates', label: 'Subscribe' },
    { href: '/contact', label: 'Contact' },
  ]
]

export default async function RootLayout({ children }) {
  const settingsRaw = await sanityFetch(queries.publicSiteSettings)
  const settings = settingsRaw || {}
  const digestPublicEnabled = isResearchDigestPublicEnabled(settings)
  const trialMatchingEnabled = isTrialMatchingAssistantEnabled(settings)
  const siteTitle = resolveSiteTitle(settings)
  const groupName = settings?.unitName || 'London Kidney Clinical Research'
  const siteDescription = normalizeDescription(resolveSiteDescription(settings))
  const baseUrl = getSiteBaseUrl()
  const socialLinks = settings?.socialLinks || {}
  const sameAs = Object.values(socialLinks).filter(Boolean)
  const topicKeywords = collectTopicKeywords(settings)
  const logoImage = settings?.seo?.shareImage || settings?.logo
  const logo = buildOpenGraphImage(logoImage, siteTitle)
  const organizationId = `${baseUrl}#organization`
  const contactPoints = []

  if (settings?.contactEmail) {
    contactPoints.push({
      '@type': 'ContactPoint',
      contactType: 'information',
      email: settings.contactEmail
    })
  }

  if (settings?.phone) {
    contactPoints.push({
      '@type': 'ContactPoint',
      contactType: 'information',
      telephone: settings.phone
    })
  }

  const organizationSchema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': organizationId,
    name: siteTitle,
    url: baseUrl,
    description: siteDescription
  }

  if (logo?.url) organizationSchema.logo = logo.url
  if (sameAs.length) organizationSchema.sameAs = sameAs
  if (settings?.address) {
    organizationSchema.address = {
      '@type': 'PostalAddress',
      streetAddress: settings.address
    }
  }
  if (contactPoints.length) organizationSchema.contactPoint = contactPoints
  if (topicKeywords.length) organizationSchema.knowsAbout = topicKeywords
  const websiteSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${baseUrl}#website`,
    name: siteTitle,
    url: baseUrl,
    description: siteDescription,
    publisher: {
      '@id': organizationId
    }
  }
  if (topicKeywords.length) websiteSchema.keywords = topicKeywords

  return (
    <html lang="en" className={plusJakartaSans.variable}>
      <body>
        <JsonLd data={organizationSchema} />
        <JsonLd data={websiteSchema} />
        <div className="min-h-screen flex flex-col">
          {/* Purple accent bar */}
          <div className="bg-purple h-10"></div>

          {/* Navigation */}
          <nav className="sticky top-0 z-50 bg-background border-b border-black/[0.06] px-4 sm:px-6 md:px-12 pt-3 pb-1 sm:py-3">
            <div className="max-w-[1400px] mx-auto flex flex-col gap-1 sm:gap-3 lg:gap-4 lg:flex-row lg:items-center lg:justify-between">
              <Link href="/" className="w-48 max-w-full shrink-0 sm:w-52 xl:w-56">
                <Image
                  src="/brand/london-kidney.svg"
                  alt={groupName}
                  width={721}
                  height={166}
                  loading="eager"
                  className="w-full h-auto"
                />
              </Link>
              <div className="flex flex-col text-sm font-medium text-[#444] sm:flex-row sm:flex-wrap sm:gap-3 md:gap-4 md:text-base xl:gap-9">
                {navRows.map(row => (
                  <div key={row[0].href} className="flex justify-between gap-2 sm:contents">
                    {row.filter(link => !link.researchDigestOnly || digestPublicEnabled).map(link => (
                      <Link key={link.href} href={link.href} prefetch={false} className="nav-link flex min-h-11 items-center sm:min-h-0">
                        {link.label}
                      </Link>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </nav>

          {/* Main content */}
          <main className={trialMatchingEnabled ? 'flex-1 pb-[calc(7.5rem+env(safe-area-inset-bottom))] has-[>.training-page]:pb-0 sm:pb-0' : 'flex-1'}>{children}</main>

          {/* Footer */}
          <footer className={`border-t border-black/[0.08] px-4 sm:px-6 md:px-12 text-sm text-[#888] font-medium mt-6 ${trialMatchingEnabled ? 'pt-12 pb-24 sm:py-12' : 'py-12'}`}>
            <div className="max-w-[1400px] mx-auto">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                {/* Naming the city tells this London from the one in England. */}
                <span>© {new Date().getFullYear()} {groupName}, London, Ontario, Canada</span>
                <Link href="/capabilities" prefetch={false} className="hover:text-purple transition-colors">For sponsors and partners</Link>
                <a
                  href="https://github.com/proshano/KCRU-website"
                  className="hover:text-purple transition-colors"
                  target="_blank"
                  rel="noreferrer"
                >
                  Technical information about this site
                </a>
                <Link href="/privacy" prefetch={false} className="hover:text-purple transition-colors">Privacy</Link>
                <Link href="/accessibility" prefetch={false} className="hover:text-purple transition-colors">Accessibility</Link>
              </div>
            </div>
          </footer>
        </div>
        {trialMatchingEnabled && <TrialAssistantWidget />}
        <SpeedInsights />
        <Analytics />
      </body>
    </html>
  )
}
