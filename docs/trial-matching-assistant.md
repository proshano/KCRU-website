# Trial matching assistant handoff

The trial assistant helps clinicians find recruiting studies to review with a coordinator. The search uses non-identifying details and does not establish eligibility.

## Current public experience

The launcher in `app/components/TrialAssistantWidget.js` starts minimized. Hover or focus preloads the panel. Opening it shows editable examples and a reminder to leave out identifying information. An example only fills the input. Send starts the search. Where supported, the Web Speech API (`en-CA`) can fill the same input for review.

On small screens the panel uses a modal dialog sized to the visual viewport. On larger screens the site remains interactive. Escape or the minimize button returns focus to the launcher. Opening a study minimizes the panel. The launcher indicates when a search is running or has results. A full reload clears the in-memory conversation.

Results show the captured details, reasons for each suggestion, expandable public summaries and study links. **Edit details** lets the user revise each answer. Re-running an edit drops the old profile and uses the corrected transcript, retaining the questions for context. **New patient** clears the search. Reset also works while a request is running.

The widget is intentionally hidden on `/admin`, `/login`, `/protected`, `/trials/manage`, `/trials/approvals`, `/updates/admin`, and `/under-construction`. The route `/trials/find` is a noindexed fallback page that points visitors back to the floating widget.

## Gating and study roster

The feature only mounts when `siteSettings.trialMatchingAssistant.enabled` is true. `lib/trialMatchingSettings.js` treats any missing value as false, so older datasets can have a valid `siteSettings` document with `trialMatchingAssistant: null` and still hide the widget.

The public chat model is configured separately from the study-summary and publication-classification workflows. Provider credentials live only in server environment variables. `siteSettings.trialMatchingAssistant.llmProvider` and `.llmModel` override the older trial-summary LLM fields for this assistant only. If those assistant fields are blank, the API falls back to trial-summary LLM settings and then the general summary settings for backward compatibility.

The public assistant only sees studies returned by `queries.trialMatchingStudies` in `lib/sanity.js`. That query filters to `status == "recruiting"` and returns public study fields only:

- title
- lay summary
- inclusion criteria

Coming soon and active-not-recruiting studies do not participate in the public chat flow even though the matcher itself can technically score any study object it receives.

## Request and ranking flow

Both public routes call `prepareTrialMatchRequest`. This checks the feature flag, enforces the 32 KiB request limit and loads the recruiting roster. The per-origin limit of 30 requests per 15 minutes is checked before the shared hourly limit. The conversation is bounded to the last 12 messages and 600 characters per message.

1. `/api/trials/match/chat` passes the sanitized history and current profile to `getTrialMatchTurn`. A complete shorthand message such as `GFR 40 ACR 45 IgA` or `On peritoneal dialysis` can skip extraction. The same applies to simple answers to a focused question with a known profile. Unknown text, negation, multiple values or an edit spanning several turns go through `generateTrialMatchConversation`. Its prompt includes all recruiting titles and up to six inclusion excerpts per study. The response must contain a structured profile and a readiness flag.
2. The server binds reported labs to their own labels. Unitless ACR and PCR default to mg/mmol. Same-test conversion keeps the original reported value for display. Estimates across tests are soft evidence. Near a threshold or with only a cross-test estimate, the fallback asks for coordinator confirmation. Do not infer dialysis status from eGFR alone.
3. A relevant study can prompt a focused question about kidney function or urine protein. Each fixed question is asked at most once. The optional `rankingPreview` lets the clinician proceed without the answer. When ready, the chat response includes `rankingPending: true` and a summary. The panel displays it immediately.
4. `/api/trials/match/rank` receives the bounded transcript and profile. `prepareTrialRanking` uses diagnosis, user text and study evidence before taking up to twelve candidates. The model sees the public titles, lay summaries and full inclusion criteria under short aliases. It returns up to six possible studies with brief reasons. The output can vary. The server checks clear conflicts with dialysis requirements, standalone diabetes criteria and a single unqualified ACR or PCR threshold. A different assay, a borderline measurement or an alternative cohort needs review.
5. If ranking fails or produces no suggestions, the fallback requires supporting population evidence and hides unlikely results. The panel identifies these suggestions as a basic text search. With no suitable suggestions, the user can edit, add details or browse all studies. A provider failure with no supported fallback offers a ranking retry.

`useTrialAssistant` spaces requests by at least 600 ms to respect the server’s per-origin bucket. Each model request has a 25-second deadline and each browser request has a 35-second deadline. A failed chat restores the draft. A failed ranking can retry only the ranking step. Stop aborts the request. Reset also invalidates the active controller so a delayed response cannot replace another patient’s results. Minimize allows the search to continue.

## Staff workflow

Staff no longer enter trial-matching metadata in the Study Manager or approvals editor. The assistant operates from the existing public study record instead of any assistant-specific fields.

ClinicalTrials.gov sync still refreshes inclusion and exclusion criteria plus the synced CT.gov payload in `lib/trialSync.js`, but the assistant does not depend on any separate study-matching metadata object. Do not add new staff-only assistant fields unless product requirements explicitly change.

## Privacy and safety rules

Patient details stay ephemeral. The public flow does not write transcripts, patient profiles, or chat outputs to Sanity. The assistant must only expose public-safe study metadata such as title, `laySummary`, and inclusion criteria. It must not expose clinician-only or coordinator-only fields such as internal communication summaries.

The public UI tells users to avoid names, exact birth dates, contact details, and record numbers; the routes bound the transcript but do not try to scrub it (see `sanitizeTrialMatchMessages`). The rate limiter stores hashed claims in Sanity (`lib/securityRateLimit.js`), so it is shared across instances and survives restarts.

## Key files

- `app/components/TrialAssistantWidget.js` loads the panel and displays progress when minimized.
- `app/components/TrialAssistantPanel.js` and `TrialAssistantResults.js` render the conversation, editor and results.
- `app/components/useTrialAssistant.js` manages the search lifecycle. `useTrialDictation.js` handles the optional microphone.
- `lib/trialMatchTurn.js` handles shorthand, model extraction, focused questions and ranking handover.
- `app/layout.js`: global mount point for the widget and small-screen bottom spacing
- `app/api/trials/match/chat/route.js`: public chat API, conversation turn, follow-up selection, and the `rankingPending` handover
- `app/api/trials/match/rank/route.js`: public ranking API for the second half of a results turn
- `lib/trialMatchApi.js`: rate limits, body bounds, and Sanity context shared by both routes
- `lib/trialMatchRanking.js`: shortlist, interim reply, LLM ranking with rule-based fallback, closing replies
- `app/trials/find/page.js`: informational fallback page for the assistant
- `lib/summaries.js`: structured LLM prompts, `generateTrialMatchConversation()`, `generateTrialMatchStudyRanking()`, and `buildTrialEligibilityCatalogForPrompt()`
- `lib/patientProfileSchema.js`: patient profile schema, normalization, summary chips
- `lib/trialMatcher.js`: deterministic fallback matching and ranking logic
- `lib/urineProtein.js`: deterministic urine protein parsing, conversion, threshold extraction, and conservative comparison helpers
- `lib/trialMatchingSettings.js`: feature-flag check and assistant-specific LLM setting resolution
- `lib/sanity.js`: `queries.trialMatchingSettings` and `queries.trialMatchingStudies`
- `lib/trialSync.js`: ClinicalTrials.gov sync and study import pipeline
- `app/trials/manage/StudyManagerClient.js`: coordinator workflow for editing live studies and syncing CT.gov data
- `app/trials/approvals/edit/ApprovalEditClient.js`: approval-side editing workflow for pending submissions
- `app/trials/approvals/ApprovalClient.js`: approval review list
- `sanity/schemas/siteSettings.js`: global assistant toggle and assistant-specific LLM settings
- `tests/trialMatcher.test.js`: fallback matcher regression tests
- `tests/urineProtein.test.js`: urine protein parsing and conversion regression tests
- `docs/trial-matching-pilot.md`: coordinator beta checklist and validation scenarios

## Verification and troubleshooting

Start with the feature flag. If the widget is missing locally or in preview, inspect the current `siteSettings` document and check `trialMatchingAssistant.enabled`. A missing field reads as disabled.

Run `node --test tests/trialMatch*.test.js tests/urineProtein.test.js` for focused checks, then `npm test` and `npm run lint`.

For manual checks, use synthetic cases from `docs/trial-matching-pilot.md`. Try skipping a question, editing two answers, minimizing while ranking, opening a study and returning, and resetting during a slow response. Check short mobile viewports and keyboard focus. Verify hidden admin pages and the disabled assistant response in a test environment.
