# JiraPilot

JiraPilot is a read-only Jira global page for project health and delivery analytics. It uses the signed-in user's Jira access and displays partial or unavailable results when Jira does not return enough data to verify a metric.

## Problem JiraPilot solves

Project and sprint signals are spread across Jira projects, issue lists, boards, sprint views, and issue history. JiraPilot brings the currently visible data into one explainable dashboard so teams can review workload, delivery signals, project health, and sprint performance without changing Jira data.

## Current implementation

Phase 3 Milestones 1–7 are implemented. The app includes:

- A portfolio dashboard with visible project health signals, overdue work, due-soon work, verified blockers, and recent issues.
- Project analytics for total, unresolved, current Done, overdue, and due-soon issues within the selected project scope.
- Project health reasons with unresolved, overdue, due-soon, stale, unresolved blocker, and affected unresolved issue counts.
- Scrum board and sprint selection, active sprint issue-count progress, sprint issue lists, and a history-based burndown when Jira history can be verified.
- Closed-sprint visible Done issue counts and a mean across up to the six most recent fully verified closed sprints.
- Loading, empty, error, partial, and unavailable states for Jira data paths.
- An opt-in in-page AI Assistant using the Atlassian Forge LLMs API to explain allowlisted aggregate metrics.

The completion chart groups **issues currently in the Done status category** by Jira resolution month. It is a distribution for the current Done cohort, not a complete historical completion trend: issues that were resolved and later reopened are not included.

## AI Assistant

The AI Assistant makes an Atlassian-hosted Forge LLM `chat()` request only after the user selects **Send**. It uses the `claude-haiku-5-5` model and the active selected-project or all-visible-projects scope. The resolver sends an allowlist of aggregate metric values and per-metric completeness labels, plus the user's current question and up to eight recent chat messages. JiraPilot does not fetch individual Jira records for the AI request or add issue descriptions, comments, assignees, issue keys, project names, or diagnostic notes to the aggregate payload. Chat history stays in the current browser page session and is not persisted by JiraPilot.

Each request allows up to 1,200 completion tokens and has a 20-second backend soft deadline under Forge's standard 25-second UI function limit. If the answer reaches the token limit, JiraPilot retains the original question and accumulated answer and offers an explicit continuation request. Continuation merges new text, removes repeated paragraphs and block prefixes, joins split-word boundaries, and is bounded at 24,000 characters. If a continuation adds nothing, JiraPilot preserves the answer and offers a manual retry with a stronger non-repetition instruction. The answer is marked complete only when Forge LLM reports `finish_reason: end_turn`. The frontend watchdog releases the composer after a bridge timeout and preserves a useful late response when no newer request or project scope has superseded it. The app never retries automatically. The Forge LLM chat call has no documented cancellation option; a timed-out request may continue upstream, so an explicit retry can incur another charge. Authorization and configuration failures are not retryable from the chat panel.

JiraPilot checks the LLM `finish_reason`. It does not cut responses at a character limit. A response that did not end normally is marked incomplete, and the user can explicitly ask the assistant to continue. Safe resolver logs contain request duration/outcome, status, sanitized error name/code, trace/request ID, finish reason, and token counts. They exclude prompts, chat history, Jira records, raw errors, and stacks.

The input boundary rejects common email, phone, issue-key, and credential patterns. The user-authored question and recent chat are sent as typed, so do not paste issue descriptions, comments, names, or other confidential content; pattern checks cannot identify every kind of personal information. The assistant is not Rovo Chat and does not receive Rovo context. Its responses are generated and can be inaccurate, so verify decisions against Jira.

Forge LLM usage can be billed to the app developer and is subject to model rates and quotas. Rates, model IDs, and quota rules can change; review [Forge LLM pricing](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/) before a release.

No API key or third-party external AI service is configured. The Atlassian-hosted Forge LLM module enables the Claude family, and the resolver selects the model. Adding the module to an existing Forge app triggers a major app version change and requires installation administrators to review and approve the app update. The current working tree includes this module; this QA session did not deploy it or any other changes.

Saved reports, exports, and scheduled weekly summaries are not implemented.

## Technology stack

- Atlassian Forge Jira global page.
- Forge Custom UI with React 16 and standard HTML/CSS.
- `@forge/bridge` `requestJira` for current-user-authorized Jira reads.
- Create React App (`react-scripts`) for the frontend production build and Jest test runner.
- Forge Node.js 26 runtime for the existing resolver module.
- `@forge/llm` 1.1.2 for server-side access to Atlassian-hosted LLMs.

## Architecture

- `manifest.yml` wires the Jira global page to `static/hello-world/build` and declares the existing resolver function.
- `static/hello-world/src/api/jiraClient.js` wraps Jira requests, timeouts, API errors, offset pagination, and token pagination.
- `static/hello-world/src/hooks/useJiraDashboardData.js` coordinates project analytics, recent issue pagination, and verified blocker lookups.
- `static/hello-world/src/hooks/useJiraSprintData.js` loads boards, sprint lists, visible sprint issues, changelogs, and velocity data.
- `static/hello-world/src/data/` contains pure metric and timeline calculations.
- React components render the dashboard, project analytics, project health, sprint progress, burndown, velocity, and data states.
- The resolver in `src/index.js` serves the AI chat request. `src/assistantService.js` validates and minimizes the payload, calls Forge `chat()`, and maps service errors to safe UI messages. It does not access Jira.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for request flows and [docs/KNOWN_LIMITATIONS.md](docs/KNOWN_LIMITATIONS.md) for behavior that needs live-site or tenant-specific verification.

Jira requests run through Forge Bridge as the current user. Jira project permissions and issue-level security still limit the visible data. The app does not use storage, external analytics services, or Jira write operations.

## Metric definitions

- **Total issues:** visible issues returned for the selected project scope.
- **Unresolved issues:** visible issues whose Jira `resolution` is empty. This is independent of status category.
- **Completed issues:** visible issues currently in the Jira Done status category.
- **Overlap:** unresolved and Done-category counts can overlap when a Done-category issue has no resolution. They are independent dimensions and must not be added as if they partition Total.
- **Overdue:** unresolved issues due before the current day in Jira's JQL date context. Issues due today are not overdue.
- **Due soon:** unresolved issues due today through seven days from today, inclusive.
- **Stale:** unresolved issues whose `updated` timestamp is earlier than the start of the day 14 days ago. This is an attention signal, not proof that work is inactive.
- **Blocked issue:** a visible unresolved issue with an explicit Jira link direction saying it is blocked by another issue, where that linked blocker is visible and has an empty resolution. Blockers are deduplicated by key; affected issues are deduplicated by key and attributed to the affected issue's project.
- **Project health:** “At risk” when overdue unresolved work exists; “Needs attention” when there is no overdue work but due-soon, stale, or verified unresolved blocker signals exist; “No current alerts” only when all required checks are complete and those signals are zero. Incomplete checks produce “Data incomplete,” not a health score.
- **Active sprint progress:** visible issues in the selected active sprint whose current Jira status category is Done, divided by all visible issues in that sprint. This is issue-count progress, not story-point progress. Missing status categories or incomplete issue pagination suppress the percentage.
- **Team velocity:** current Done-category issues visible in each closed sprint on the selected Scrum board. The average is the arithmetic mean across the six most recent closed sprints with complete visible issue pagination and verifiable dates, or fewer when six are not available.
- **Sprint burndown:** remaining visible sprint issues reconstructed from Jira status and sprint-membership changelogs. It is unavailable when the necessary history cannot be verified.

Partial positive counts are marked as lower bounds. If an incomplete query returns no verified issues, the value is unavailable rather than zero.

## Requirements and setup

Install Node.js/npm and Forge CLI. Authenticate the CLI with `forge login` when needed. Use a Jira site with access to the projects and, for sprint features, Jira Software boards and sprint data.

From the repository root, install Forge package dependencies:

```powershell
npm ci
```

Install the Custom UI dependencies from its package directory:

```powershell
Set-Location static/hello-world
npm ci
```

## Development and validation

Start the Custom UI development server:

```powershell
Set-Location static/hello-world
npm start
```

Use an installed development app and Jira site for Forge Bridge and live Jira testing. Start the Forge tunnel from the repository root in a separate terminal:

```powershell
forge tunnel
```

Run resolver validation tests from the repository root, then build the production resource and run existing frontend tests from `static/hello-world`:

```powershell
Set-Location <repository-root>
npm test

Set-Location static/hello-world
npm run build
npm test -- --watchAll=false
```

The non-interactive frontend test command used in this QA is `npm test -- --watchAll=false --runInBand`.

Run the Forge manifest checks from the repository root:

```powershell
forge lint
```

Deploy only after review and explicit release approval:

```powershell
forge deploy --non-interactive --e development
```

Install on a Jira site only when needed:

```powershell
forge install --non-interactive --site <site-url> --product jira --environment development
```

An app upgrade is needed when scopes or other installation-affecting manifest settings change. Code-only deployment does not require `forge install --upgrade`.

## Required Jira permissions

`manifest.yml` declares only read scopes used by the project, issue, board, sprint, and JQL APIs:

- `read:jira-work`
- `read:board-scope:jira-software`
- `read:project:jira`
- `read:sprint:jira-software`
- `read:issue-details:jira`
- `read:jql:jira`

There are no Jira write scopes. The Forge LLM module is a separate manifest capability and does not add Jira permissions.

## Known limitations

- Jira visibility, issue security, licensing, API limits, and field availability can make results incomplete for a user's account.
- The app does not store snapshots. Project resolution-date distribution uses only issues currently in Done; it cannot reconstruct all historical completions or reopened issues.
- Sprint progress and velocity use visible issue counts and current status categories, not story points or historical sprint-end snapshots.
- Burndown depends on complete issue, status, sprint membership, and changelog data. A chart is withheld when those histories cannot be reconstructed safely.
- Team velocity loads closed sprint issue pages from the selected board, with up to three sprint requests in flight. Large boards can take time or hit Jira rate limits.
- Forge LLM answers can be inaccurate and use only aggregate metrics, so individual issue questions and detailed root-cause analysis are unsupported.
- The AI consistency guard checks known subset constraints (for example, unresolved cannot exceed a complete total). Unresolved and Done-category counts intentionally may overlap. Dashboard queries are independent Jira requests, not an atomic snapshot; an inconsistency blocks AI explanation and asks for a refresh, but does not identify its cause.
- The resolver applies a 20-second soft deadline under Forge's standard 25-second UI function limit. Forge LLM calls do not expose a documented cancellation option, so a timed-out request may finish upstream. Retrying is explicit and may create another billable request.
- The assistant reports incomplete `finish_reason` responses and offers manual continuation in separate bounded requests. A long answer can still reach the 24,000-character continuation-history limit and then requires a narrower question; the UI does not silently trim text.
- Obvious contact, credential, and Jira issue-key patterns in chat text are rejected, but automated pattern checks cannot detect every kind of personal information. Users should keep all personal and confidential data out of questions.
- Forge LLM usage is billed to the app developer. Model rates can change, and unpaid Marketplace apps share a documented hourly quota across all environments and installations.
- Saved reports, exports, Rovo Chat integration, and scheduled summaries remain future work.
- This repository has not been live-tested against every Jira permission configuration, project workflow, board, or tenant-specific status setup.

## Project scope notes

See [docs/MVP_SCOPE.md](docs/MVP_SCOPE.md) for the product scope, metric definitions, and read-only access model.

## QA and demo notes

- [docs/FINAL_QA_REPORT.md](docs/FINAL_QA_REPORT.md) records local checks and what could not be verified live.
- [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) contains a product walkthrough and a 3–5 minute demo script.
