'use client'

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { TrialSection } from './TrialCards'
import { matchesTrialSearch, normalizeTrialSearchText } from '@/lib/trialSearch'

/**
 * Reports the ?area= query parameter. It lives in its own Suspense boundary because the
 * page is prerendered: useSearchParams() would otherwise turn the whole list into
 * client-side rendering, and the prerender does not know the query string anyway.
 */
function AreaParamSync({ onChange }) {
  const searchParams = useSearchParams()
  const area = searchParams.get('area') || null

  useEffect(() => {
    onChange(area)
  }, [area, onChange])

  return null
}

function isModifiedClick(event) {
  return (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.button !== 0
  )
}

function groupTrialsByStatus(trials) {
  const groups = { recruiting: [], comingSoon: [], activeNotRecruiting: [], completed: [] }

  for (const trial of trials) {
    if (trial.status === 'recruiting') groups.recruiting.push(trial)
    else if (trial.status === 'coming_soon') groups.comingSoon.push(trial)
    else if (trial.status === 'active_not_recruiting' || trial.status === 'closed') groups.activeNotRecruiting.push(trial)
    else if (trial.status === 'completed') groups.completed.push(trial)
  }

  return groups
}

function StudySearch({ query, onChange, resultCount, onViewResults }) {
  const inputRef = useRef(null)
  const countLabel = resultCount === 0
    ? 'No matches'
    : `${resultCount} ${resultCount === 1 ? 'study' : 'studies'}`

  return (
    <form
      role="search"
      onSubmit={(event) => {
        event.preventDefault()
        if (resultCount > 0) onViewResults()
      }}
      className="group flex min-w-0 items-center rounded-2xl border-2 border-purple/60 bg-white p-2 pl-4 shadow-md shadow-purple/10 ring-4 ring-purple/5 transition hover:shadow-lg hover:shadow-purple/10 focus-within:border-purple focus-within:ring-purple/20 motion-reduce:transition-none"
    >
      <label className="flex min-w-0 flex-1 cursor-text items-center gap-2 md:gap-4">
        <svg
          aria-hidden="true"
          className="h-6 w-6 shrink-0 text-purple motion-safe:animate-[study-search-scan_1.2s_ease-in-out_0.4s] motion-safe:transition-transform motion-safe:group-hover:scale-110 motion-safe:group-focus-within:-rotate-12 motion-safe:group-focus-within:scale-110"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.25}
          strokeLinecap="round"
        >
          <circle cx="10.5" cy="10.5" r="7.5" />
          <path d="m16 16 5 5" />
        </svg>
        <span className="relative flex min-w-0 flex-1 items-center text-base md:text-lg">
          <span className={query ? 'sr-only' : 'pointer-events-none absolute max-w-full truncate text-gray-600'}>
            <span className="font-semibold text-purple">Search studies</span>
            <span className="hidden sm:inline"> by condition, name, or investigator</span>
          </span>
          <input
            ref={inputRef}
            type="search"
            enterKeyHint="search"
            value={query}
            onChange={(event) => onChange(event.target.value)}
            className="h-11 w-full min-w-0 bg-transparent text-gray-900 caret-purple outline-none [&::-webkit-search-cancel-button]:hidden"
          />
        </span>
      </label>
      {query && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange('')
            inputRef.current.focus()
          }}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-gray-600 hover:bg-purple/5 hover:text-purple focus-visible:ring-2 focus-visible:ring-purple active:bg-purple/10"
        >
          <svg aria-hidden="true" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      )}
      <span role="status" className="sr-only">{countLabel}</span>
      <button
        type="submit"
        disabled={resultCount === 0}
        aria-label={resultCount ? `View ${countLabel}` : countLabel}
        className="group/results ml-1 flex min-h-11 shrink-0 items-center justify-center gap-1 rounded-xl bg-purple px-2 text-sm font-semibold tabular-nums text-white transition-colors enabled:hover:bg-purple/90 enabled:active:bg-purple/80 focus-visible:ring-2 focus-visible:ring-purple focus-visible:ring-offset-2 disabled:bg-purple/10 disabled:text-purple sm:ml-2 sm:gap-2 sm:px-4"
      >
        <span className="max-[359px]:hidden">{countLabel}</span>
        <span className="hidden max-[359px]:inline">{resultCount || countLabel}</span>
        {resultCount > 0 && (
          <svg aria-hidden="true" className="h-4 w-4 motion-safe:transition-transform motion-safe:group-hover/results:translate-y-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m-7-7 7 7 7-7" />
          </svg>
        )}
      </button>
    </form>
  )
}

/**
 * Client component for trials page with instant area filtering and search
 */
export default function TrialsClient({ allTrials, areas }) {
  const [searchQuery, setSearchQuery] = useState('')
  const resultsRef = useRef(null)
  // The prerendered page shows the full list; the area filter arrives from the URL
  // after hydration, so a plain /trials visit renders the same before and after.
  const [selectedArea, setSelectedArea] = useState(null)

  const selectArea = useCallback((nextArea, event) => {
    if (event) {
      if (isModifiedClick(event)) return
      event.preventDefault()
    }
    const normalized = nextArea || null
    setSelectedArea(normalized)
    if (typeof window !== 'undefined') {
      const nextHref = normalized ? `/trials?area=${encodeURIComponent(normalized)}` : '/trials'
      const currentHref = `${window.location.pathname}${window.location.search}`
      if (currentHref !== nextHref) {
        window.history.pushState(null, '', nextHref)
      }
    }
  }, [])

  const clearFilters = useCallback(() => {
    setSearchQuery('')
    if (selectedArea) {
      selectArea(null)
    }
  }, [selectedArea, selectArea])

  // Filter by therapeutic area first (from URL param or instant pill click)
  const areaFilteredTrials = useMemo(() => {
    if (!selectedArea) return allTrials
    return allTrials.filter((t) =>
      Array.isArray(t.areaSlugs)
        ? t.areaSlugs.includes(selectedArea)
        : t.therapeuticAreas?.some((a) => a.slug === selectedArea)
    )
  }, [allTrials, selectedArea])

  // Search only the selected area. Each row's search text is built once on first use.
  const trials = useMemo(() => {
    if (!searchQuery.trim()) return areaFilteredTrials

    const searchWords = normalizeTrialSearchText(searchQuery).split(' ').filter(Boolean)
    if (searchWords.length === 0) return areaFilteredTrials

    return areaFilteredTrials.filter((trial) => matchesTrialSearch(trial, searchWords))
  }, [areaFilteredTrials, searchQuery])

  // The status summary always describes the full list, even when filters are active.
  const allByStatus = useMemo(() => groupTrialsByStatus(allTrials), [allTrials])
  const resultsByStatus = useMemo(
    () => trials === allTrials ? allByStatus : groupTrialsByStatus(trials),
    [trials, allTrials, allByStatus]
  )

  const visibleAreas = useMemo(
    () => areas.filter((a) => a.trialCount > 0),
    [areas]
  )

  const selectedAreaLabel = useMemo(() => {
    if (!selectedArea) return ''
    const match = areas.find((a) => a.slug === selectedArea)
    return match?.label || match?.name || selectedArea
  }, [areas, selectedArea])

  return (
    <>
      <Suspense fallback={null}>
        <AreaParamSync onChange={setSelectedArea} />
      </Suspense>

      <div className="mb-8 grid gap-4 xl:grid-cols-[5fr_2fr] xl:items-center xl:gap-8">
        <StudySearch
          query={searchQuery}
          onChange={setSearchQuery}
          resultCount={trials.length}
          onViewResults={() => {
            resultsRef.current.focus({ preventScroll: true })
            resultsRef.current.scrollIntoView({ block: 'start' })
          }}
        />

        <div className="grid grid-cols-[auto_auto] items-center justify-start gap-x-4 gap-y-2 text-sm empty:hidden sm:flex sm:flex-wrap sm:gap-x-6 xl:grid xl:justify-end xl:gap-x-8">
          {allByStatus.recruiting.length > 0 && (
            <div className="flex items-center gap-2">
              <span className="relative flex h-3 w-3 shrink-0">
                <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-60 motion-safe:animate-ping" />
                <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
              </span>
              <span className="font-medium">{allByStatus.recruiting.length} recruiting</span>
            </div>
          )}
          {allByStatus.comingSoon.length > 0 && (
            <div className="flex items-center gap-2 text-gray-600">
              <span className="h-3 w-3 rounded-full bg-amber-400 flex-shrink-0" />
              <span>{allByStatus.comingSoon.length} coming soon</span>
            </div>
          )}
          {allByStatus.activeNotRecruiting.length > 0 && (
            <div className="flex items-center gap-2 text-gray-600">
              <span className="h-3 w-3 rounded-full bg-purple flex-shrink-0" />
              <span>{allByStatus.activeNotRecruiting.length} active, not recruiting</span>
            </div>
          )}
          {allByStatus.completed.length > 0 && (
            <div className="flex items-center gap-2 text-gray-600">
              <span className="h-3 w-3 rounded-full bg-gray-400 shrink-0" />
              <span>{allByStatus.completed.length} completed</span>
            </div>
          )}
        </div>
      </div>

      {/* Therapeutic area filter pills */}
      {areas.length > 0 && (
        <div className="mb-8">
          <p className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-3">
            Filter by area
          </p>
          <div className="flex flex-wrap gap-2">
            {/* Show All button */}
            <Link
              href="/trials"
              prefetch={false}
              onClick={(event) => selectArea(null, event)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-full transition-colors ${
                !selectedArea
                  ? 'bg-purple text-white'
                  : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
              }`}
            >
              All
              <span className={`text-xs ${!selectedArea ? 'text-white/70' : 'text-gray-500'}`}>
                ({allTrials.length})
              </span>
            </Link>
            {visibleAreas.map((area) => {
              const isActive = selectedArea === area.slug
              const label = area.label || area.name
              return (
                <Link
                  key={area._id}
                  href={`/trials?area=${encodeURIComponent(area.slug)}`}
                  prefetch={false}
                  onClick={(event) => selectArea(area.slug, event)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-full transition-colors ${
                    isActive
                      ? 'bg-purple text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {area.icon && <span>{area.icon}</span>}
                  {label}
                  <span className={`text-xs ${isActive ? 'text-white/70' : 'text-gray-500'}`}>
                    ({area.trialCount})
                  </span>
                </Link>
              )
            })}
          </div>
        </div>
      )}

      <section
        ref={resultsRef}
        aria-label="Study results"
        tabIndex={-1}
        className="scroll-mt-44 space-y-4 outline-none sm:scroll-mt-40 lg:scroll-mt-24"
      >
        {(selectedArea || searchQuery) && (
          <div className="flex flex-wrap items-center gap-x-2 text-sm">
            <span className="min-w-0 break-words text-gray-600">
              Showing {trials.length} {trials.length === 1 ? 'study' : 'studies'}
              {selectedArea && (
                <> in <span className="font-medium text-gray-900">
                  {selectedAreaLabel}
                </span></>
              )}
              {searchQuery && (
                <> matching &quot;<span className="font-medium text-gray-900">{searchQuery}</span>&quot;</>
              )}
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="min-h-11 font-medium text-purple hover:underline focus-visible:ring-2 focus-visible:ring-purple active:text-purple/80"
            >
              Clear {selectedArea && searchQuery ? 'all' : 'filter'}
            </button>
          </div>
        )}

        <TrialSection 
          title="Currently Recruiting" 
          trials={resultsByStatus.recruiting}
          defaultOpen={true}
          dotColor="bg-emerald-500"
        />

        <TrialSection 
          title="Coming Soon" 
          trials={resultsByStatus.comingSoon}
          defaultOpen={true}
          dotColor="bg-amber-400"
        />

        <TrialSection 
          title="Active, Not Recruiting" 
          subtitle="These studies are ongoing but no longer accepting new participants."
          trials={resultsByStatus.activeNotRecruiting}
          defaultOpen={true}
          dotColor="bg-purple"
        />

        <TrialSection 
          title="Completed" 
          trials={resultsByStatus.completed}
          defaultOpen={false}
          dotColor="bg-gray-400"
        />
      </section>

      {/* Empty state */}
      {trials.length === 0 && (
        <div className="text-center py-16 border border-dashed border-gray-200 rounded-lg">
          <svg 
            className="mx-auto h-12 w-12 text-gray-300 mb-4" 
            fill="none" 
            viewBox="0 0 24 24" 
            stroke="currentColor"
          >
            <path 
              strokeLinecap="round" 
              strokeLinejoin="round" 
              strokeWidth={1.5} 
              d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" 
            />
          </svg>
          <p className="text-gray-500 text-lg mb-1">No studies found</p>
          <p className="text-gray-400">
            {searchQuery 
              ? 'Try adjusting your search terms' 
              : 'Check back soon for new opportunities'
            }
          </p>
          {(searchQuery || selectedArea) && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 text-purple hover:text-purple/80 font-medium text-sm"
            >
              Clear filters
            </button>
          )}
        </div>
      )}
    </>
  )
}
