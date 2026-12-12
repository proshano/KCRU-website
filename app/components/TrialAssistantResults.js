import Link from 'next/link'

const actionClass = 'inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-purple hover:underline active:text-purple/80 focus-visible:outline-purple'

export function StudyListLink({ onNavigate }) {
  return (
    <Link href="/trials" prefetch={false} onClick={onNavigate} className={actionClass}>
      All studies
      <span aria-hidden="true">→</span>
    </Link>
  )
}

export default function TrialAssistantResults({ results, profileSummary, onNavigate }) {
  return (
    <section aria-labelledby="trial-assistant-results" className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 id="trial-assistant-results" className="text-lg font-bold tracking-tight">
          {results.length} possible {results.length === 1 ? 'study' : 'studies'}
        </h3>
        <StudyListLink onNavigate={onNavigate} />
      </div>
      {profileSummary && <p className="text-sm font-semibold leading-relaxed text-purple">{profileSummary}</p>}
      <p className="pb-2 text-sm leading-relaxed text-gray-600">
        {results[0].fallback && 'These suggestions use a basic search of the study descriptions. '}
        A study coordinator will need to confirm eligibility.
      </p>
      {results.map((row) => (
        <article key={row._id} className="space-y-2 rounded-2xl border border-gray-200 bg-white px-4 pt-4 pb-2 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
            <span className="h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
            Recruiting
          </div>
          <h4 className="text-[15px] font-bold leading-snug text-gray-950">{row.title}</h4>
          {row.matchedReasons?.slice(0, 2).map((reason) => (
            <p key={reason} className="text-sm leading-relaxed text-gray-700">{reason}</p>
          ))}
          {row.missingReasons?.slice(0, 2).map((reason) => (
            <p key={reason} className="text-sm leading-relaxed text-amber-900">{reason}</p>
          ))}
          <div className="flex flex-wrap items-start justify-between gap-x-4">
            {row.screeningSummary && (
              <details className="min-w-0 open:w-full">
                <summary className="min-h-11 cursor-pointer content-center rounded-lg text-sm font-medium text-gray-600 hover:text-purple active:text-purple/80 focus-visible:outline-purple">
                  Summary
                </summary>
                <p className="pb-2 text-sm leading-relaxed text-gray-700">{row.screeningSummary}</p>
              </details>
            )}
            {row.slug && (
              <Link
                href={`/trials/${row.slug}`}
                prefetch={false}
                onClick={onNavigate}
                aria-label={`View study — ${row.title}`}
                className={`${actionClass} ml-auto`}
              >
                View study <span aria-hidden="true">→</span>
              </Link>
            )}
          </div>
        </article>
      ))}
    </section>
  )
}
