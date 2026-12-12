'use client'

import { memo, useCallback, useState, useMemo, useEffect, useRef } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import AltmetricScript from '@/app/components/AltmetricScript'
import { buildOutboundRedirectUrl } from '@/lib/outboundLinks'
import { getShareButtons, shareIcons } from '@/lib/sharing'
import { findResearchersForPublication } from '@/lib/publicationUtils'
import {
  findYearForPublicationHash,
  getPublicationAnchorId,
  getPublicationKey,
  revealLinkedPublication,
} from '@/lib/publicationIdentity'
import { METHODOLOGICAL_FOCUS_TAGS, STUDY_DESIGN_TAGS, TOPIC_TAGS } from '@/lib/classificationTaxonomy'

const DEFAULT_VISIBLE_TAGS = 5
const METHODS_VISIBLE_TAGS = 4
const YEAR_DETAILS_TIMEOUT_MS = 10000

function groupPublicationsByYear(pubs) {
  const grouped = {}
  for (const pub of pubs) {
    const year = String(pub.year || 'Unknown')
    if (!grouped[year]) grouped[year] = []
    grouped[year].push(pub)
  }
  return grouped
}

// Reuse each year's details across filters and close/reopen, including in-flight
// requests. On slow connections, bound the wait before showing the link fallback.
function useYearDetails(openYears, byYear) {
  const [details, setDetails] = useState({})
  const pending = useRef(new Set())

  useEffect(() => {
    for (const year of openYears) {
      if (!byYear[year]?.[0]?.deferred || details[year] !== undefined || pending.current.has(year)) continue
      pending.current.add(year)
      const controller = new AbortController()
      const timeout = window.setTimeout(() => controller.abort(), YEAR_DETAILS_TIMEOUT_MS)
      fetch(`/api/publications/year/${year}`, { signal: controller.signal })
        .then(response => {
          if (!response.ok) throw new Error('Could not load publication details')
          return response.json()
        })
        .then(data => setDetails(prev => ({ ...prev, [year]: data })))
        .catch(() => setDetails(prev => ({ ...prev, [year]: null })))
        .finally(() => {
          window.clearTimeout(timeout)
          pending.current.delete(year)
        })
    }
  }, [openYears, byYear, details])

  const retry = useCallback(year => {
    setDetails(prev => ({ ...prev, [year]: undefined }))
  }, [])
  return { details, retry }
}

/**
 * Normalize a publication's tags to their canonical categories. The tag sets come from
 * lib/classificationTaxonomy.js, so a tag added there shows up here without a second list.
 */
function normalizePublicationTags(pub) {
  const allTags = [
    ...(pub.topics || []),
    ...(pub.studyDesign || []),
    ...(pub.methodologicalFocus || []),
  ]

  const cleanTopics = []
  const cleanStudyDesign = []
  const cleanMethodologicalFocus = []

  for (const tag of allTags) {
    if (TOPIC_TAGS.has(tag) && !cleanTopics.includes(tag)) {
      cleanTopics.push(tag)
    } else if (STUDY_DESIGN_TAGS.has(tag) && !cleanStudyDesign.includes(tag)) {
      cleanStudyDesign.push(tag)
    } else if (METHODOLOGICAL_FOCUS_TAGS.has(tag) && !cleanMethodologicalFocus.includes(tag)) {
      cleanMethodologicalFocus.push(tag)
    }
  }

  return {
    ...pub,
    topics: cleanTopics,
    studyDesign: cleanStudyDesign,
    methodologicalFocus: cleanMethodologicalFocus,
  }
}

export default function PublicationsBrowser({
  publications: rawPublications,
  researchers,
  provenance,
  altmetricEnabled,
  hideYearCounts = false,
}) {
  const [activeFilter, setActiveFilter] = useState(null) // { type: 'topic' | 'studyDesign' | 'methodologicalFocus', value: string }
  const [openYears, setOpenYears] = useState(() => new Set())
  const [hasOpenedAnyYear, setHasOpenedAnyYear] = useState(false)
  const [visibleCounts, setVisibleCounts] = useState({
    default: DEFAULT_VISIBLE_TAGS,
    methods: METHODS_VISIBLE_TAGS,
  })
  const pendingScrollHashRef = useRef('')

  useEffect(() => {
    if (typeof window === 'undefined') return undefined

    const computeVisible = () => {
      const w = window.innerWidth
      const defaultCount = w >= 1280 ? 5 : w >= 900 ? 4 : 2
      const methodsCount = w >= 1280 ? 4 : w >= 900 ? 3 : 2
      return { default: defaultCount, methods: methodsCount }
    }

    const syncVisible = () => {
      const next = computeVisible()
      setVisibleCounts((prev) =>
        prev.default === next.default && prev.methods === next.methods ? prev : next
      )
    }

    syncVisible()

    if (typeof window.matchMedia === 'function') {
      const xlQuery = window.matchMedia('(min-width: 1280px)')
      const lgQuery = window.matchMedia('(min-width: 900px)')
      if (typeof xlQuery.addEventListener === 'function') {
        xlQuery.addEventListener('change', syncVisible)
        lgQuery.addEventListener('change', syncVisible)
        return () => {
          xlQuery.removeEventListener('change', syncVisible)
          lgQuery.removeEventListener('change', syncVisible)
        }
      }
    }

    window.addEventListener('resize', syncVisible)
    return () => window.removeEventListener('resize', syncVisible)
  }, [])

  // The server already applied exclusions and sorted by display date.
  const publications = useMemo(
    () => rawPublications.map(normalizePublicationTags),
    [rawPublications]
  )

  const allByYear = useMemo(() => groupPublicationsByYear(publications), [publications])
  const { details, retry } = useYearDetails(openYears, allByYear)
  const altmetricTrigger = useMemo(
    () => ({ openYears, activeFilter, details }),
    [openYears, activeFilter, details]
  )

  // Aggregate tag stats from all publications
  const tagStats = useMemo(() => aggregateTagStats(publications), [publications])

  // Filter publications based on active filter (preserves sorted order)
  const filteredPublications = useMemo(() => {
    if (!activeFilter) return publications
    return publications.filter((pub) => {
      const { type, value } = activeFilter
      if (type === 'topic') return (pub.topics || []).includes(value)
      if (type === 'studyDesign') return (pub.studyDesign || []).includes(value)
      if (type === 'methodologicalFocus') return (pub.methodologicalFocus || []).includes(value)
      return true
    })
  }, [publications, activeFilter])

  // Build display from filtered publications
  const { byYear, years } = useMemo(() => {
    const grouped = activeFilter ? groupPublicationsByYear(filteredPublications) : allByYear
    return {
      byYear: grouped,
      years: Object.keys(grouped).sort((a, b) => b - a),
    }
  }, [activeFilter, allByYear, filteredPublications])

  const byYearRef = useRef(byYear)
  useEffect(() => {
    byYearRef.current = byYear
  }, [byYear])

  // Open the matching lazy year section (clearing any hiding filter if needed) and scroll to #paper-… links.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined

    const revealFromHash = () => {
      const hash = window.location.hash
      pendingScrollHashRef.current = ''
      if (!hash) return

      if (revealLinkedPublication(hash, document)) return

      const targetYear = findYearForPublicationHash(hash, allByYear)
      if (!targetYear) return

      pendingScrollHashRef.current = hash
      if (!findYearForPublicationHash(hash, byYearRef.current)) {
        setActiveFilter(null)
      }
      setOpenYears((prev) => {
        if (prev.has(targetYear)) return prev
        const next = new Set(prev)
        next.add(targetYear)
        return next
      })
      setHasOpenedAnyYear(true)
    }

    revealFromHash()
    window.addEventListener('hashchange', revealFromHash)
    return () => window.removeEventListener('hashchange', revealFromHash)
  }, [allByYear])

  useEffect(() => {
    const pendingHash = pendingScrollHashRef.current
    if (!pendingHash || typeof window === 'undefined') return undefined

    const frameId = window.requestAnimationFrame(() => {
      if (window.location.hash === pendingHash && revealLinkedPublication(pendingHash, document)) {
        pendingScrollHashRef.current = ''
      }
    })

    return () => window.cancelAnimationFrame(frameId)
  }, [openYears, activeFilter, details])

  const handleYearToggle = useCallback((year, nextOpen) => {
    setOpenYears((prev) => {
      if (prev.has(year) === nextOpen) return prev
      const next = new Set(prev)
      if (nextOpen) {
        next.add(year)
      } else {
        next.delete(year)
      }
      return next
    })
    if (nextOpen) setHasOpenedAnyYear(true)
  }, [])

  const handleTagClick = useCallback((type, value) => {
    setActiveFilter(prev => prev?.type === type && prev?.value === value ? null : { type, value })
  }, [])

  const clearFilter = () => {
    setActiveFilter(null)
  }

  return (
    <div className="space-y-8">
      {altmetricEnabled && hasOpenedAnyYear && (
        <AltmetricScript triggerKey={altmetricTrigger} />
      )}

      <ResearchProfile
        tagStats={tagStats}
        activeFilter={activeFilter}
        onTagClick={handleTagClick}
        totalPublications={publications.length}
        visibleCounts={visibleCounts}
      />

      {activeFilter && (
        <div className="flex items-center gap-3 p-4 bg-purple/5 border border-purple/20 rounded-lg">
          <span className="text-sm text-[#1a1a1a]">
            Showing <strong className="text-purple">{filteredPublications.length}</strong> of {publications.length} publications with tag:
          </span>
          <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple text-white text-sm font-medium">
            {activeFilter.value}
            <button
              onClick={clearFilter}
              className="ml-1 hover:bg-white/20 rounded-full p-0.5 transition-colors"
              aria-label="Clear filter"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </span>
        </div>
      )}

      <YearSections
        years={years}
        byYear={byYear}
        openYears={openYears}
        details={details}
        onRetry={retry}
        onYearToggle={handleYearToggle}
        researchers={researchers}
        provenance={provenance}
        altmetricEnabled={altmetricEnabled}
        onTagClick={handleTagClick}
        activeFilter={activeFilter}
        hideYearCounts={hideYearCounts}
      />
    </div>
  )
}

function aggregateTagStats(publications) {
  const topics = {}
  const studyDesign = {}
  const methodologicalFocus = {}

  for (const pub of publications) {
    for (const t of pub.topics || []) {
      topics[t] = (topics[t] || 0) + 1
    }
    for (const s of pub.studyDesign || []) {
      studyDesign[s] = (studyDesign[s] || 0) + 1
    }
    for (const m of pub.methodologicalFocus || []) {
      methodologicalFocus[m] = (methodologicalFocus[m] || 0) + 1
    }
  }

  const sortByCount = (obj) =>
    Object.entries(obj)
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }))

  return {
    topics: sortByCount(topics),
    studyDesign: sortByCount(studyDesign),
    methodologicalFocus: sortByCount(methodologicalFocus),
    total: publications.length,
  }
}

function ResearchProfile({ tagStats, activeFilter, onTagClick, totalPublications, visibleCounts }) {
  const { topics, studyDesign, methodologicalFocus } = tagStats
  const hasAnyTags = topics.length > 0 || studyDesign.length > 0 || methodologicalFocus.length > 0

  const [expanded, setExpanded] = useState({
    topic: false,
    studyDesign: false,
    methodologicalFocus: false,
  })

  if (!hasAnyTags) return null

  const allCounts = [...topics, ...studyDesign, ...methodologicalFocus].map((t) => t.count)
  const maxCount = Math.max(...allCounts, 1)

  const renderTagSection = (items, label, typeKey) => {
    if (!items.length) return null

    const limit = typeKey === 'methodologicalFocus' ? visibleCounts.methods : visibleCounts.default
    const visibleItems = expanded[typeKey] ? items : items.slice(0, limit)
    const hasOverflow = items.length > limit
    const hiddenCount = Math.max(items.length - limit, 0)

    return (
      <div className="space-y-2">
        <h3 className="text-sm font-medium text-[#666] uppercase tracking-wide">{label}</h3>
        <div className="flex flex-wrap items-center gap-2">
          {visibleItems.map(({ name, count }) => (
            <TagBar
              key={name}
              name={name}
              count={count}
              maxCount={maxCount}
              total={totalPublications}
              isActive={activeFilter?.type === typeKey && activeFilter?.value === name}
              onClick={() => onTagClick(typeKey, name)}
            />
          ))}
          {hasOverflow && (
            <button
              onClick={() => setExpanded((prev) => ({ ...prev, [typeKey]: !prev[typeKey] }))}
              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-semibold bg-purple/10 border border-purple/20 text-purple hover:bg-purple/20 transition-colors"
              title={expanded[typeKey] ? 'Show fewer tags' : 'Show all tags'}
              aria-label={expanded[typeKey] ? 'Collapse tags' : `Show ${hiddenCount} more tags`}
            >
              <span className="leading-none">
                {expanded[typeKey] ? 'Hide' : `+${hiddenCount}`}
              </span>
              <span className="text-base leading-none">{expanded[typeKey] ? '▲' : '▼'}</span>
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <section className="bg-white border border-black/[0.06] p-5 space-y-4">
      <h2 className="text-xl font-semibold text-[#1a1a1a]">Research Profile</h2>

      {renderTagSection(topics, 'Research Areas', 'topic')}
      {renderTagSection(studyDesign, 'Study Types', 'studyDesign')}
      {renderTagSection(methodologicalFocus, 'Methods & Approaches', 'methodologicalFocus')}
    </section>
  )
}

function TagBar({ name, count, maxCount, total, isActive, onClick }) {
  const ratio = count / maxCount
  const opacity = 0.4 + ratio * 0.6
  const rawPct = total > 0 ? (count / total) * 100 : 0
  const percentage = rawPct > 0 && rawPct < 1 ? 1 : Math.round(rawPct)

  return (
    <button
      onClick={onClick}
      className={`
        group relative inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-semibold 
        transition-colors cursor-pointer
        ${isActive 
          ? 'bg-purple text-white shadow-sm' 
          : 'text-purple hover:ring-2 hover:ring-purple/30'
        }
      `}
      style={isActive ? {} : { backgroundColor: `rgba(102, 51, 153, ${opacity * 0.15})` }}
      title={`${count} publications (${percentage}% of total) – Click to filter`}
    >
      <span>{name}</span>
      <span
        className={`text-xs px-2 py-0.5 rounded-full ${
          isActive ? 'bg-white/25 text-white' : 'bg-purple/20 text-purple/80'
        }`}
      >
        {`${percentage}%`}
      </span>
    </button>
  )
}

function YearSections({
  years,
  byYear,
  openYears,
  details,
  onRetry,
  onYearToggle,
  researchers,
  provenance,
  altmetricEnabled,
  onTagClick,
  activeFilter,
  hideYearCounts,
}) {
  if (years.length === 0) {
    return (
      <p className="text-[#666] text-center py-8">No publications match the current filter.</p>
    )
  }

  return (
    <div className="space-y-2">
      {years.map((year, idx) => (
        <YearBlock
          key={year}
          year={year}
          pubs={byYear[year] || []}
          isOpen={openYears.has(year)}
          details={details[year]}
          onRetry={onRetry}
          onToggle={onYearToggle}
          researchers={researchers}
          provenance={provenance}
          altmetricEnabled={altmetricEnabled}
          onTagClick={onTagClick}
          activeFilter={activeFilter}
          isLatestYear={idx === 0}
          hideYearCounts={hideYearCounts}
        />
      ))}
    </div>
  )
}

// An open year can contain hundreds of cards. Opening another one should
// leave those cards alone while it loads.
const YearBlock = memo(function YearBlock({
  year,
  pubs,
  isOpen,
  details,
  onRetry,
  onToggle,
  researchers,
  provenance,
  altmetricEnabled,
  onTagClick,
  activeFilter,
  isLatestYear,
  hideYearCounts,
}) {
  const deferred = pubs[0]?.deferred
  const loading = deferred && details === undefined
  const incomplete = deferred && !loading && pubs.some(pub => !details?.[getPublicationKey(pub)])
  return (
    <section className="border border-black/[0.06] bg-white">
      <details
        className="group"
        open={isOpen}
        onToggle={(event) => {
          const nextOpen = event.currentTarget.open
          if (nextOpen !== isOpen) onToggle(year, nextOpen)
        }}
      >
        <summary className="flex w-full cursor-pointer list-none items-center justify-between text-left px-6 py-4 hover:bg-[#fafafa] transition-colors">
          <div className="flex items-center gap-4">
            <span className="text-2xl font-bold text-purple">{year}</span>
            {hideYearCounts ? (
              isLatestYear && (
                <span className="text-sm text-[#888] font-medium">click to view publications</span>
              )
            ) : (
              <span className="text-sm text-[#888] font-medium">{pubs.length} publications</span>
            )}
          </div>
          <span className="text-purple text-lg font-bold hidden group-open:inline" aria-hidden>
            −
          </span>
          <span className="text-purple text-lg font-bold group-open:hidden" aria-hidden>
            +
          </span>
        </summary>
        {isOpen && loading && <p role="status" className="px-6 pb-4 text-sm text-[#666]">Loading publications…</p>}
        {isOpen && incomplete && (
          <p role="status" className="px-6 pb-4 text-sm text-[#666]">
            Some author lists and summaries couldn’t load. You can still open the papers below.{' '}
            <button type="button" className="font-semibold text-purple underline" onClick={() => onRetry(year)}>
              Try again
            </button>
          </p>
        )}
        {isOpen && !loading && (
          <div className="border-t border-black/[0.06] divide-y divide-black/[0.06]">
            {pubs.map((pub) => (
              <PublicationItem
                key={getPublicationKey(pub)}
                pub={deferred ? { ...pub, ...details?.[getPublicationKey(pub)] } : pub}
                researchers={researchers}
                provenance={provenance}
                altmetricEnabled={altmetricEnabled}
                onTagClick={onTagClick}
                activeFilter={activeFilter}
              />
            ))}
          </div>
        )}
      </details>
    </section>
  )
})

function PublicationItem({ pub, researchers, provenance, altmetricEnabled, onTagClick, activeFilter }) {
  const shareButtons = getShareButtons(pub).map((btn) => ({
    ...btn,
    url: buildOutboundRedirectUrl(btn.url),
  }))
  const matchedResearchers = findResearchersForPublication(pub, researchers, provenance)
  const hasAltmetricId = Boolean(pub?.doi || pub?.pmid)
  const showAltmetric = altmetricEnabled && hasAltmetricId
  const rawPublicationHref = pub.url || (pub.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${pub.pmid}/` : `https://doi.org/${pub.doi}`)
  const publicationHref = buildOutboundRedirectUrl(rawPublicationHref)

  return (
    <article
      id={getPublicationAnchorId(pub) || undefined}
      className="p-6 space-y-3 bg-white border border-black/[0.05] shadow-sm rounded scroll-mt-36 md:scroll-mt-24 target:ring-2 target:ring-purple"
    >
      <div className="flex flex-wrap items-start gap-4">
        <div className="flex-1 min-w-[240px] space-y-1">
          <h3 className="text-lg font-semibold leading-snug">
            <a
              href={publicationHref}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[#1a1a1a] hover:text-purple transition-colors"
            >
              {pub.title}
            </a>
          </h3>
          <p className="text-sm text-[#666]">{pub.authors?.join(', ')}</p>
          <p className="text-xs text-[#888] font-medium">
            {pub.journal} {pub.year && `· ${pub.year}`}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2 flex-wrap">
            {shareButtons.map((btn) => (
              <a
                key={btn.platform}
                href={btn.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-black/[0.08] bg-white text-purple hover:bg-purple/5 transition-colors"
                aria-label={btn.ariaLabel}
              >
                {shareIcons[btn.icon] ? (
                  <span dangerouslySetInnerHTML={{ __html: shareIcons[btn.icon] }} />
                ) : (
                  <span>↗</span>
                )}
              </a>
            ))}
          </div>
          {showAltmetric && (
            <div
              className="altmetric-embed"
              data-badge-type="donut"
              data-badge-popover="right"
              data-link-target="_blank"
              data-doi={pub.doi || undefined}
              data-pmid={pub.doi ? undefined : pub.pmid}
            />
          )}
        </div>
      </div>
      {matchedResearchers.length > 0 && (
        <div className="flex flex-wrap gap-2 text-sm">
          {matchedResearchers.map((r) => {
            const researcherSlug = typeof r.slug === 'string' ? r.slug : r.slug?.current
            return (
              <Link
                key={r._id}
                href={researcherSlug ? `/team/${researcherSlug}` : '#'}
                prefetch={false}
                className="inline-flex items-center gap-2 border border-black/[0.08] px-3 py-1.5 hover:border-purple transition-colors"
              >
                <Avatar photoUrl={r.photoUrl} name={r.name} />
                <span className="text-purple font-medium">{r.name}</span>
              </Link>
            )
          })}
        </div>
      )}
      {pub.laySummary && (
        <p className="text-sm text-[#666] bg-[#F5F3F0] border border-black/[0.06] p-4 leading-relaxed">
          {pub.laySummary}
        </p>
      )}
      <ClassificationTags pub={pub} onTagClick={onTagClick} activeFilter={activeFilter} />
    </article>
  )
}

function ClassificationTags({ pub, onTagClick, activeFilter }) {
  const topics = pub.topics || []
  const studyDesign = pub.studyDesign || []
  const methodologicalFocus = pub.methodologicalFocus || []

  // Build tags with their type info for filtering
  const tagItems = [
    ...topics.map((t) => ({ name: t, type: 'topic' })),
    ...studyDesign.map((s) => ({ name: s, type: 'studyDesign' })),
    ...methodologicalFocus.map((m) => ({ name: m, type: 'methodologicalFocus' })),
  ]

  if (tagItems.length === 0) return null

  return (
    <div className="flex flex-wrap gap-2 text-xs">
      {tagItems.map((tag, idx) => {
        const isActive = activeFilter?.type === tag.type && activeFilter?.value === tag.name
        return (
          <button
            key={`tag-${idx}-${tag.name}`}
            onClick={() => onTagClick(tag.type, tag.name)}
            className={`
              inline-block px-2 py-0.5 rounded-full font-medium cursor-pointer
              transition-[transform,background-color,color] hover:scale-105
              ${isActive 
                ? 'bg-purple text-white' 
                : 'bg-purple/10 text-purple hover:bg-purple/20'
              }
            `}
            title={`Filter by "${tag.name}"`}
          >
            {tag.name}
          </button>
        )
      })}
    </div>
  )
}

function Avatar({ photoUrl, name }) {
  if (photoUrl) {
    return (
      <Image
        src={photoUrl}
        alt=""
        width={24}
        height={24}
        className="h-6 w-6 rounded-full object-cover"
      />
    )
  }
  return (
    <span aria-hidden="true" className="h-6 w-6 rounded-full bg-[#E8E5E0] text-xs flex items-center justify-center text-[#888] font-semibold">
      {name?.slice(0, 1)?.toUpperCase() || '?'}
    </span>
  )
}
