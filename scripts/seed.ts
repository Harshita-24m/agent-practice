// SPDX-License-Identifier: Apache-2.0
// Copyright (C) 2026 Shogo Technologies, Inc.
/**
 * Seeds the documents table used by the search app.
 * Idempotent: skips anything whose title already exists.
 *   DATABASE_URL=file:./prisma/dev.db bun run scripts/seed.ts
 */
import { prisma } from '../src/lib/db'

const DOCUMENTS = [
  {
    title: 'How to triage an incoming bug report',
    category: 'runbooks',
    tags: 'bugs triage severity sla',
    body: `Every bug lands in the Reported column first. Within one working day it should be moved to Triaged and given a severity. Severity 1 means customer data is at risk or the product is unusable for everyone: page the on-call engineer immediately and open a problem card. Severity 2 is a broken core flow with a workaround — it should be assigned and in progress within the sprint. Severity 3 and 4 are cosmetic or rare; batch them into the weekly grooming session. If the report has no reproduction steps, comment asking for them before touching the severity field.`,
  },
  {
    title: 'Rolling back a bad deploy',
    category: 'runbooks',
    tags: 'deploy rollback release incident',
    body: `If a deploy causes errors, roll back first and investigate afterwards. Never debug forward on production. Run the rollback workflow for the last known good release tag; it takes about ninety seconds to swap the traffic. Confirm the error rate drops on the dashboard before announcing the rollback in the incident channel. Then open a problem card linking the failed deploy, the rollback, and the error spike, and write a short timeline while it is fresh.`,
  },
  {
    title: 'Rotating an API key safely',
    category: 'policies',
    tags: 'security secrets credentials rotation',
    body: `API keys never go in source code, commit history, or frontend bundles. Store them in the environment secret store and read them server-side only. To rotate a key: create the new key, deploy with both keys present, wait for the rollout to finish, verify traffic is on the new key, then revoke the old one. Rotate immediately if a key has been pasted into a chat, an issue, or a screenshot. Rotation is a five minute job; a leaked key is not.`,
  },
  {
    title: 'Understanding the search ranking score',
    category: 'guides',
    tags: 'search ranking relevance scoring',
    body: `Results are ranked on a weighted term score. A term in the title is worth ten points, a term in the tags six, and a term in the body two points per occurrence up to a cap. An exact phrase match in the title adds a twenty point bonus, and recently updated documents get a small tiebreaker boost. Every query term must appear somewhere in the document for it to match at all — this is an AND across terms, not an OR.`,
  },
  {
    title: 'Writing a useful postmortem',
    category: 'guides',
    tags: 'incident postmortem review blameless',
    body: `A postmortem is blameless and specific. Describe what happened in plain language, then the timeline with timestamps, then the contributing factors — technical and organisational. The action items are the part people read, so make each one a card with an owner and a date. Avoid "be more careful" as a mitigation; if a step can be forgotten, it needs a check or an automated test instead.`,
  },
  {
    title: 'Database migration checklist',
    category: 'runbooks',
    tags: 'database migration schema prisma',
    body: `Additive changes are safe: new tables, new nullable columns, new indexes. Destructive changes need a two step deploy — ship code that stops reading the column, wait a release, then drop it. Never run a destructive migration during the Friday deploy window. Back up the database before any migration touching more than one table, and confirm the backup restores, not just that it was created.`,
  },
  {
    title: 'On-call expectations and escalation',
    category: 'policies',
    tags: 'oncall escalation pager incident',
    body: `The on-call engineer is responsible for acknowledging pages within five minutes during their shift. If the page is not acknowledged, it escalates to the secondary after ten minutes. Escalate early rather than late: if you have been debugging for fifteen minutes without a clear direction, bring in the secondary and open an incident channel. Being on call does not mean being online all night — it means being reachable.`,
  },
  {
    title: 'Style guide for error messages',
    category: 'guides',
    tags: 'ux errors copy writing',
    body: `Error messages say what failed, why, and what the person can do next. "Something went wrong" is not an error message. Include the status code when the failure is an HTTP response so support can correlate it with logs, and never show a raw stack trace to an end user. Keep the tone plain and avoid blaming the reader.`,
  },
  {
    title: 'Setting up a local development environment',
    category: 'guides',
    tags: 'setup local development environment onboarding',
    body: `Install bun, then run the install command at the project root. Copy the example environment file and fill in the database URL — the default points at a local SQLite file. Start the server and the client with the dev command; the client proxies API calls to the API port so there is no CORS setup needed. If the port is already in use, check for a stale server process before changing configuration.`,
  },
  {
    title: 'What counts as a security incident',
    category: 'policies',
    tags: 'security incident classification escalation',
    body: `Any suspected exposure of credentials, personal data, or internal systems is a security incident, even if it turns out to be a false alarm. Report it within one hour of discovery. Do not try to determine whether it is "really" a problem before reporting — that judgement belongs to the security reviewer. Preserve logs and evidence; do not delete the affected resource until the reviewer has signed off.`,
  },
  {
    title: 'Search index troubleshooting',
    category: 'runbooks',
    tags: 'search index troubleshooting performance',
    body: `If a document exists in the database but does not show up in search, check three things in order: the document body is not empty, the query terms are spelled as they appear in the document, and the category filter is not excluding it. Search matching is case-insensitive for ASCII text but does not stem words, so "deploy" will not match "deploying" unless both forms appear.`,
  },
  {
    title: 'How code review works here',
    category: 'guides',
    tags: 'code review pull request merge',
    body: `Every change goes through a pull request, including small ones. A reviewer should respond within one working day; if they cannot, reassign rather than leaving it open. Approve when the change is correct and readable, not when it is perfect — suggest optional polish as a follow-up instead of blocking. The author merges after approval and a green build.`,
  },
  {
    title: 'Capacity planning basics',
    category: 'guides',
    tags: 'capacity planning scaling performance',
    body: `Track the growth of your slowest resource, not your busiest one. A service that handles ten times the traffic but a database that hits its connection limit at three times is a database problem, not a traffic problem. Review the numbers monthly and write down the threshold at which each limit gets hit, so the decision to scale is made from data rather than surprise.`,
  },
  {
    title: 'Feature flag lifecycle',
    category: 'policies',
    tags: 'feature flags release rollout cleanup',
    body: `A flag is temporary scaffolding. Every flag gets an owner and an expiry date when it is created — default ninety days. Roll out to internal users first, then a small percentage, then everyone. Once a flag has been fully on for two weeks, delete it and the code path it guards; a flag that outlives its rollout becomes a permanent untested branch.`,
  },
  {
    title: 'Reading a stack trace',
    category: 'guides',
    tags: 'debugging stack trace errors',
    body: `Read a stack trace from the bottom up to find what triggered it and from the top down to find where it broke. The first frame that is your own code is usually the interesting one. Framework frames are noise until you understand the call path. If the error message names a function or a file, search the codebase for that name — the trace is often the fastest route to the source.`,
  },
  {
    title: 'Dependency upgrade policy',
    category: 'policies',
    tags: 'dependencies upgrade security packages',
    body: `Security patches get applied within a week of a high severity advisory. Major version upgrades are scheduled deliberately with a card, because they often carry breaking changes. Never upgrade a dependency as drive-by work inside an unrelated change. Lockfiles are committed, and a lockfile change should have a matching reason in the pull request description.`,
  },
  {
    title: 'Writing tests that fail for the right reason',
    category: 'guides',
    tags: 'testing regression assertions coverage',
    body: `A regression test should fail when the bug is present and pass when the fix is applied. Write the test first, watch it fail, then make it pass. A test that passes before the fix proves nothing. Assert on behaviour that matters to a caller — the status code, the response shape, the user visible result — rather than on internal state.`,
  },
  {
    title: 'Escalating a stalled card',
    category: 'runbooks',
    tags: 'board escalation stale cards sla',
    body: `A card is stale when it has sat in the same column past its service level target without a comment. Before escalating, check the thread: if the owner has asked a question and nobody answered, the blocker is the unanswered question. Ask one specific question, tagging the assignee. Only reassign when the owner is away or the card is unassigned, and say why you reassigned it so the history is clear.`,
  },
  {
    title: 'Storage and data retention',
    category: 'policies',
    tags: 'data retention storage privacy',
    body: `Temp files are cleared when the runtime restarts. Anything that must survive a restart belongs in a persisted location such as the database or the project bucket. Large binary assets belong in object storage with a content addressed key, never in the repository. Logs are kept for thirty days; personal data is purged on request within thirty days of a verified request.`,
  },
  {
    title: 'Debugging a failing background job',
    category: 'runbooks',
    tags: 'debugging background jobs cron logs',
    body: `Start with the job's output file, not its exit code. A background task that was killed at the timeout looks the same as one that failed. Check the last line of output for the actual error, and check whether the job was started twice — duplicate work is more common than a crash. Long running services should be declared as services so they are restarted automatically after a runtime recycle.`,
  },
  {
    title: 'Choosing between a card and a message',
    category: 'guides',
    tags: 'process boards tasks tracking',
    body: `If the work needs to be tracked to completion, it gets a card. If it needs a decision from a person right now, it gets a question. A chat message that asks someone to do something will be forgotten in a busy channel; a card with an owner and a column does not. When in doubt, create the card and link the message to it.`,
  },
  {
    title: 'Latency budget for a page load',
    category: 'guides',
    tags: 'performance latency frontend budget',
    body: `A page should show meaningful content within one second on a middling connection. That budget covers the document, the bundle, and the first data fetch. Keep the initial bundle small and lazy load anything below the fold. Data fetches should be debounced while typing and cancelled when the query changes, otherwise slow responses arrive out of order and flicker the results list.`,
  },
  {
    title: 'Incident communication cadence',
    category: 'policies',
    tags: 'incident communication updates status',
    body: `During an incident, post a status update every fifteen minutes in the incident channel, even when the update is that nothing has changed. Silence reads as a paralysis. Updates say what is known, what is being tried, and when the next update will come. Once the incident is resolved, post a single closing summary with the impact, the duration, and the link to the postmortem.`,
  },
  {
    title: 'Accessibility checklist for new screens',
    category: 'guides',
    tags: 'accessibility a11y keyboard contrast',
    body: `Every interactive element is reachable by keyboard and has a visible focus ring. Text contrast meets WCAG AA against its background. Form inputs have real labels, not just placeholders. Icon only buttons carry an accessible name. Announce asynchronous results with a live region so screen reader users learn that the search finished. Test at a narrow viewport as well as desktop.`,
  },
]

async function main() {
  let created = 0
  let skipped = 0
  for (const doc of DOCUMENTS) {
    const existing = await prisma.document.findFirst({ where: { title: doc.title } })
    if (existing) {
      skipped++
      continue
    }
    await prisma.document.create({ data: doc })
    created++
  }
  console.log(`seeded: ${created} created, ${skipped} skipped, ${DOCUMENTS.length} total`)
}

main()
  .catch((err) => {
    console.error('seed failed:', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
