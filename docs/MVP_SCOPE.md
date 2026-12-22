# JiraPilot Product Scope and Metric Definitions

## Purpose

JiraPilot is a read-only Jira global page for project health, issue analytics, and board-specific sprint delivery signals. Phase 3 Milestones 1–7 are implemented. The React Custom UI reads Jira data as the current user and presents verified metrics with explicit partial and unavailable states.

## Architecture and access model

- The app is an Atlassian Forge Jira **Custom UI with React**.
- `jira:globalPage` serves the built frontend from `static/hello-world/build`.
- The frontend uses Forge Bridge `requestJira`; Jira permissions and issue-level security apply.
- The existing backend resolver is not called by the frontend and does not access Jira.
- The app does not use app-level Jira access, storage, external analytics, or write operations.
- Declared scopes are limited to reads for Jira work, projects, JQL, boards, sprint data, and issue details.

## Implemented features

1. **Dashboard:** Visible project health, open work, overdue and due-soon issues, verified blockers, recent issues, and active sprint progress.
2. **Project analytics:** Total, open, current Done, overdue, and due-soon issue counts in the selected project scope.
3. **Project health:** Open, overdue, due-soon, stale, unresolved blocker, and affected open issue counts with transparent reasons.
4. **Scrum boards and sprints:** Board and sprint selection, active sprint issue lists and progress, closed-sprint team velocity, and a Jira-history-based burndown when it can be verified.
5. **Partial-data handling:** Incomplete pagination, missing required fields, inaccessible linked issues, and API failures are represented as partial, unavailable, or error states rather than fabricated zeros.

The AI Assistant and Reports pages are planned-feature previews. Rovo and other AI services are not connected, the example prompts are static, saved reports and exports are not implemented, no AI recommendations are generated, and no Jira data is sent to an AI service.

## Metric definitions

| Metric | Definition |
|---|---|
| Total issues | Issues visible to the current user in the selected project scope. |
| Open issue | An issue whose Jira `resolution` is empty. |
| Completed issue | An issue currently in the Jira Done status category. This is not an all-time completion count. |
| Overdue | An unresolved issue with a due date before today in Jira's JQL date context. Issues due today are not overdue. |
| Due soon | An unresolved issue due today through seven days from today, inclusive. |
| Stale | An unresolved issue whose `updated` timestamp is earlier than `startOfDay("-14d")`. It is an attention signal, not proof that work is inactive. |
| Blocked issue | A visible open issue with an explicit Jira link direction describing it as blocked by another issue, where the linked issue is visible and has an empty resolution. Status text is not used to infer a blocker. |
| Unresolved blocker | A distinct visible linked issue with an empty resolution that blocks at least one visible open issue. In project health, it is attributed to each affected issue's project; affected issue counts are deduplicated by issue key. |
| Project health | “At risk” when at least one overdue unresolved issue exists. “Needs attention” when no overdue issue exists but a due-soon issue, stale issue, or verified unresolved blocker exists. “No current alerts” requires complete checks with zero of those signals. Any missing required data yields “Data incomplete.” This is a categorical summary, not a score or forecast. |
| Active sprint progress | Visible issues in the selected active sprint currently in Jira's Done status category divided by all visible issues in that sprint. It is issue-count progress, not story-point progress. Missing status categories or incomplete pagination suppress the percentage. |
| Closed sprint count | Visible issues in a closed sprint currently in Jira's Done status category. Counts require complete issue pagination and valid visible issue status data. |
| Team velocity | Arithmetic mean of the completed visible issue counts from up to the six most recent fully verifiable closed sprints on the selected Scrum board. Active and future sprints are excluded. |
| Sprint burndown | Remaining visible sprint issues reconstructed from issue creation, sprint membership, and status changelog history. The chart is unavailable when required history or status categories cannot be verified. |
| Resolution-date distribution | Issues currently in the Done status category grouped by Jira resolution month over the last six calendar months. Reopened issues are excluded, so this is not a complete historical completion trend. |

Incomplete positive counts are lower bounds. If an incomplete query has no verified items, the value is unavailable rather than zero. Missing project, status, date, resolution, relationship, or history data must not be treated as a zero or a confirmed healthy signal.

## Read-only behavior

- Jira API calls use read operations only.
- The app does not create, edit, transition, assign, comment on, or delete Jira issues.
- There are no Jira write scopes, external services, background polling, or issue-data snapshots.
- Jira text is displayed as untrusted content; issue text is not executed as instructions.

## Limitations

- Counts are limited to projects and issues the current user can browse. Issue security can make visible project totals lower than the site's total.
- Jira search freshness, pagination limits, rate limiting, and request failures can produce partial results.
- Workflow status categories and resolution practices vary between projects. Core completion checks use Jira status categories and resolution data, not status names.
- Due-date ranges are evaluated by Jira JQL and its date context. Issues without due dates are not counted as overdue or due soon.
- Sprint data requires accessible Jira Software boards, sprint data, and issue history. Visible issue counts are not story points.
- The project resolution-date distribution cannot include currently reopened issues without complete project history.
- The Team Velocity view loads each closed sprint's visible issue pages on the selected board, with limited parallel requests; large boards can take longer or encounter Jira rate limits.
- AI summaries, AI recommendations, Rovo integration, saved reports, and weekly reporting remain future work.
