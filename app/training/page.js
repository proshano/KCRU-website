import Link from 'next/link'
import { sanityFetch, queries } from '@/lib/sanity'
import { buildOpenGraph, buildTwitterMetadata, normalizeDescription } from '@/lib/seo'
import { resolveTrainingPage, trainingInquiryPath } from '@/lib/trainingPage'

export const revalidate = 3600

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
    <div className="mx-auto max-w-[1320px] space-y-12 px-6 py-8 md:px-12 md:py-12">
      <div className="grid items-start gap-8 lg:grid-cols-[1.65fr_1fr] lg:gap-12 xl:gap-16">
        <header>
          {page.trainingEyebrow && (
            <p className="mb-2 text-sm font-semibold uppercase tracking-[0.08em] text-[#666]">
              {page.trainingEyebrow}
            </p>
          )}
          <h1 className="text-balance text-4xl font-bold tracking-tight sm:text-5xl">{page.trainingTitle}</h1>
          <p className="mt-6 max-w-2xl whitespace-pre-line text-pretty text-lg leading-relaxed text-[#333] sm:text-xl sm:leading-relaxed">
            {page.trainingDescription}
          </p>
          <p className="mt-4 max-w-2xl whitespace-pre-line leading-relaxed text-[#555]">{page.trainingOverview}</p>
          <div className="mt-4 flex flex-wrap gap-x-8">
            <ResearchLink href="/team">{page.trainingTeamLabel}</ResearchLink>
            <ResearchLink href="/trials">{page.trainingStudiesLabel}</ResearchLink>
          </div>
        </header>

        <section className="rounded-xl bg-purple/[0.055] p-6 sm:p-8">
          <h2 className="text-balance text-2xl font-bold tracking-tight">{page.trainingInquiryTitle}</h2>
          <p className="mt-4 whitespace-pre-line text-pretty leading-relaxed text-[#444]">{page.trainingInquiryText}</p>
          <Link
            href={trainingInquiryPath}
            prefetch={false}
            className="btn-primary mt-6 text-balance text-center focus-visible:outline-offset-4 focus-visible:outline-purple active:bg-purple"
          >
            {page.trainingInquiryLabel}
          </Link>
        </section>
      </div>

      <section>
        <h2 className="text-balance text-2xl font-bold tracking-tight sm:text-3xl">{page.trainingLearningTitle}</h2>
        {page.trainingLearningIntro && (
          <p className="mt-4 max-w-3xl whitespace-pre-line text-pretty leading-relaxed text-[#444]">
            {page.trainingLearningIntro}
          </p>
        )}
        <dl className="mt-8 divide-y divide-black/10 border-y border-black/10">
          {page.trainingTopics.map(topic => (
            <div key={topic._key} className="grid gap-2 py-6 md:grid-cols-[1fr_2fr] md:gap-8 lg:gap-12">
              <dt className="text-balance text-lg font-semibold tracking-tight">{topic.title}</dt>
              <dd className="max-w-3xl whitespace-pre-line text-pretty leading-relaxed text-[#555]">{topic.description}</dd>
            </div>
          ))}
        </dl>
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

function ResearchLink({ href, children }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className="arrow-link min-h-11 focus-visible:outline-offset-4 focus-visible:outline-purple active:underline"
    >
      {children}
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M5 12h14M12 5l7 7-7 7" />
      </svg>
    </Link>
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
