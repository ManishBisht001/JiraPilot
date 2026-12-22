# JiraPilot

JiraPilot is a read-only Jira global page for project health and delivery analytics. It uses the signed-in user's Jira access and displays partial or unavailable results when Jira does not return enough data to verify a metric.

## Problem JiraPilot solves

Project and sprint signals are spread across Jira projects, issue lists, boards, sprint views, and issue history. JiraPilot brings the currently visible data into one explainable dashboard so teams can review workload, delivery signals, project health, and sprint performance without changing Jira data.

## Current implementation

Phase 3 Milestones 1–7 are implemented. The app includes:

- A portfolio dashboard with visible project health signals, overdue work, due-soon work, verified blockers, and recent issues.
- Project analytics for total, unresolved, current Done, overdue, and due-soon issues within the selected project scope.
- Project health reasons with open, overdue, due-soon, stale, unresolved blocker, and affected open issue counts.
- Scrum board and sprint selection, active sprint issue-count progress, sprint issue lists, and a history-based burndown when Jira history can be verified.
- Closed-sprint visible Done issue counts and a mean across up to the six most recent fully verified closed sprints.
- Loading, empty, error, partial, and unavailable states for Jira data paths.

The completion chart groups **issues currently in the Done status category** by Jira resolution month. It is a distribution for the current Done cohort, not a complete historical completion trend: issues that were resolved and later reopened are not included.

## AI and future features

The AI Assistant page and dashboard panel are previews only. JiraPilot does not currently connect to Rovo or another AI service, generate AI recommendations, or send Jira data to an AI service. Example prompts are static text and do not trigger a response. Saved reports, exports, and weekly summaries are not implemented.

## Technology stack

- Atlassian Forge Jira global page.
- Forge Custom UI with React 16 and standard HTML/CSS.
- `@forge/bridge` `requestJira` for current-user-authorized Jira reads.
- Create React App (`react-scripts`) for the frontend production build and Jest test runner.
- Forge Node.js 26 runtime for the existing resolver module.

## Architecture

- `manifest.yml` wires the Jira global page to `static/hello-world/build` and declares the existing resolver function.
- `static/hello-world/src/api/jiraClient.js` wraps Jira requests, timeouts, API errors, offset pagination, and token pagination.
- `static/hello-world/src/hooks/useJiraDashboardData.js` coordinates project analytics, recent issue pagination, and verified blocker lookups.
- `static/hello-world/src/hooks/useJiraSprintData.js` loads boards, sprint lists, visible sprint issues, changelogs, and velocity data.
- `static/hello-world/src/data/` contains pure metric and timeline calculations.
- React components render the dashboard, project analytics, project health, sprint progress, burndown, velocity, and data states.
- The resolver in `src/index.js` is retained from the starter app and is not called by the frontend. It returns static text and does not access Jira.

Jira requests run through Forge Bridge as the current user. Jira project permissions and issue-level security still limit the visible data. The app does not use storage, external analytics services, or Jira write operations.

## Metric definitions

- **Total issues:** visible issues returned for the selected project scope.
- **Open issues:** visible issues whose Jira `resolution` is empty.
- **Completed issues:** visible issues currently in the Jira Done status category.
- **Overdue:** unresolved issues due before the current day in Jira's JQL date context. Issues due today are not overdue.
- **Due soon:** unresolved issues due today through seven days from today, inclusive.
- **Stale:** unresolved issues whose `updated` timestamp is earlier than the start of the day 14 days ago. This is an attention signal, not proof that work is inactive.
- **Blocked issue:** a visible open issue with an explicit Jira link direction saying it is blocked by another issue, where that linked blocker is visible and has an empty resolution. Blockers are deduplicated by key; affected issues are deduplicated by key and attributed to the affected issue's project.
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

Build the production resource and run the frontend tests from `static/hello-world`:

```powershell
npm run build
npm test -- --watchAll=false
```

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

There are no Jira write scopes.

## Known limitations

- Jira visibility, issue security, licensing, API limits, and field availability can make results incomplete for a user's account.
- The app does not store snapshots. Project resolution-date distribution uses only issues currently in Done; it cannot reconstruct all historical completions or reopened issues.
- Sprint progress and velocity use visible issue counts and current status categories, not story points or historical sprint-end snapshots.
- Burndown depends on complete issue, status, sprint membership, and changelog data. A chart is withheld when those histories cannot be reconstructed safely.
- Team velocity loads closed sprint issue pages from the selected board, with up to three sprint requests in flight. Large boards can take time or hit Jira rate limits.
- Reports, exports, Rovo integration, and AI-generated summaries or recommendations are future work. No AI advice is currently implemented.
- This repository has not been live-tested against every Jira permission configuration, project workflow, board, or tenant-specific status setup.

## Project scope notes

See [docs/MVP_SCOPE.md](docs/MVP_SCOPE.md) for the product scope, metric definitions, and read-only access model.
