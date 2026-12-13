import Link from 'next/link'
import { sanityFetch, queries } from '@/lib/sanity'
import { buildOpenGraph, buildTwitterMetadata, normalizeDescription } from '@/lib/seo'
import { resolveTrainingPage, trainingInquiryPath } from '@/lib/trainingPage'

export const revalidate = 3600

const bodyTextClass = 'whitespace-pre-line leading-normal text-[#444] max-md:text-pretty lg:text-[1.0625rem]'

export async function generateMetadata() {
  const [settings, content] = await Promise.all([
    sanityFetch(queries.publicSiteSettings),
    sanityFetch(queries.trainingPage)
  ])
  const { trainingTitle: title, trainingDescription } = resolveTrainingPage(content)
  const description = normalizeDescription(trainingDescription)
  const canonical = '/training'

  return {
    title,
    description,
    alternates: { canonical },
    openGraph: buildOpenGraph({ settings, title, description, path: canonical }),
    twitter: buildTwitterMetadata({ settings, title, description })
  }
}

export default async function TrainingPage() {
  const [content, opportunities] = await Promise.all([
    sanityFetch(queries.trainingPage),
    sanityFetch(queries.openOpportunities)
  ])
  const page = resolveTrainingPage(content)

  return (
    <div className="training-page mx-auto max-w-[1200px] space-y-8 px-6 py-8 md:px-12 md:py-10">
      <header className="max-w-4xl">
        {page.trainingEyebrow && (
          <p className="mb-2 text-sm font-semibold uppercase tracking-[0.08em] text-[#666]">
            {page.trainingEyebrow}
          </p>
        )}
        <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">{page.trainingTitle}</h1>
        <p className="mt-4 whitespace-pre-line text-balance text-lg/normal text-[#333] sm:text-xl/normal">
          {page.trainingDescription}
        </p>
      </header>

      {page.trainingTopics.length > 0 && (
        <dl className="divide-y divide-black/10 border-y border-black/10">
          {page.trainingTopics.map(topic => (
            <div
              key={topic._key}
              className="grid gap-2 py-6 md:grid-cols-[17rem_minmax(0,1fr)] md:items-baseline md:gap-6 md:py-5 lg:grid-cols-[18rem_minmax(0,1fr)] lg:gap-12"
            >
              <dt className="text-balance text-xl font-semibold tracking-tight">{topic.title}</dt>
              <dd className={bodyTextClass}>{topic.description}</dd>
            </div>
          ))}
        </dl>
      )}

      <section aria-labelledby="training-inquiry" className="max-w-4xl pt-2 md:pt-4">
        <h2 id="training-inquiry" className="text-balance text-2xl font-bold tracking-tight sm:text-3xl">
          {page.trainingInquiryTitle}
        </h2>
        <p className={`mt-4 md:text-balance ${bodyTextClass}`}>
          {page.trainingInquiryText}
        </p>
        <Link
          href={trainingInquiryPath}
          prefetch={false}
          className="btn-primary mt-6 text-balance text-center focus-visible:outline-offset-4 focus-visible:outline-purple active:bg-purple"
        >
          {page.trainingInquiryLabel}
        </Link>
      </section>

      {opportunities?.length > 0 && (
        <section className="space-y-6">
          <h2 className="text-2xl font-bold tracking-tight">Open opportunities</h2>
          <div className="grid gap-5 md:grid-cols-2">
            {opportunities.map(role => <OpportunityCard key={role._id} role={role} />)}
          </div>
        </section>
      )}
    </div>
  )
}

function OpportunityCard({ role }) {
  return (
    <article className="p-6 bg-white border border-black/[0.06] space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-semibold text-[#1a1a1a]">{role.title}</h3>
          <p className="text-sm text-[#666]">
            {role.type && `${prettyType(role.type)} · `}{prettyStatus(role.status)}
          </p>
        </div>
        <StatusBadge status={role.status} />
      </div>
      {role.researchArea && <p className="text-sm text-[#555]">{role.researchArea}</p>}
      {role.startDate && (
        <p className="text-xs text-[#888] font-medium">
          Start: {role.startDate}{role.deadline ? ` · Apply by ${role.deadline}` : ''}
        </p>
      )}
      {role.supervisor?.length > 0 && (
        <p className="text-xs text-[#888] font-medium">
          Supervisors: {role.supervisor.map((s) => s.name).join(', ')}
        </p>
      )}
      {role.contactEmail && (
        <a
          className="arrow-link text-[13px]"
          href={`mailto:${role.contactEmail}?subject=${encodeURIComponent(role.title)}`}
        >
          Contact
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 12h14M12 5l7 7-7 7"/>
          </svg>
        </a>
      )}
    </article>
  )
}

function StatusBadge({ status }) {
  const styles = {
    open: 'text-emerald-800 bg-emerald-50 ring-1 ring-emerald-200',
    ongoing: 'text-purple bg-purple/10 ring-1 ring-purple/30',
    closed: 'text-[#666] bg-[#f5f5f5] ring-1 ring-[#ddd]'
  }
  return (
    <span className={`text-[11px] px-3 py-1 rounded-full font-semibold ${styles[status] || styles.closed}`}>
      {prettyStatus(status)}
    </span>
  )
}

function prettyStatus(status) {
  if (!status) return 'Status TBD'
  const map = {
    open: 'Open',
    closed: 'Closed',
    ongoing: 'Always accepting'
  }
  return map[status] || status
}

function prettyType(type) {
  const map = {
    phd: 'PhD Student',
    msc: 'MSc Student',
    postdoc: 'Postdoctoral Fellow',
    clinical_fellow: 'Clinical Fellow',
    ra: 'Research Assistant',
    summer: 'Summer Student',
    undergrad: 'Undergraduate Thesis',
    visiting: 'Visiting Scholar'
  }
  return map[type] || type
}
