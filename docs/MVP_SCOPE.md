# JiraPilot MVP Scope

## Purpose

JiraPilot is a Jira global dashboard for reviewing project health and delivery signals. The MVP combines live Jira project and issue data with deterministic analytics, sprint insights where available, and optional Rovo-assisted summaries and recommendations.

## Architecture and access model

- The app remains an Atlassian Forge **Custom UI with React**. It is not being migrated to UI Kit.
- The existing `jira:globalPage` module serves the React frontend from `static/hello-world/build`.
- The frontend uses Forge Bridge `requestJira` for Jira reads. Requests run as the current user, so project permissions and issue-level security continue to apply.
- Backend resolvers are reserved for backend-only work. No `asApp()` Jira access is required for the read-only MVP.
- Add only the Jira scopes required by the selected REST operations. Add Jira Software sprint read scopes only when sprint endpoints are implemented.

## MVP features

1. **Project selection:** List projects visible to the current user and let that user select one or more projects.
2. **Portfolio overview:** Show issue counts and explainable project signals for the selected projects.
3. **Overdue work:** Show unresolved issues whose due date has passed.
4. **Sprint insights:** For accessible Scrum boards, show active sprint details and visible issue progress. Projects without an active sprint or board show a clear unavailable or not-applicable state.
5. **Rovo project advice:** Let a user open a Rovo conversation with compact context from the selected project, its metrics, and a limited set of relevant issue references. Rovo can summarize risks and suggest next steps in its sidebar.
6. **Usable states:** Provide loading, empty, permission, API error, and Rovo-unavailable states. Keep non-AI analytics available when Rovo is disabled.

## Metric definitions

These are the MVP defaults. They should be kept visible in the UI or help text so the results are interpretable.

| Metric | MVP definition |
|---|---|
| Unresolved issue | An issue whose Jira `resolution` is empty. This is the basis for open-work metrics. |
| Overdue | An unresolved issue with a due date earlier than the current calendar date in the user's Jira timezone. Issues due today are not overdue. |
| Due soon | An unresolved issue due today through the next seven calendar days, inclusive. |
| Blocked | An unresolved issue with an explicit Jira issue link indicating that it is blocked by another unresolved issue. Do not infer blockage from status text alone. Show “not available” when blocker link data is unavailable. |
| Stale | An unresolved issue whose `updated` date is more than 14 calendar days old. This is an attention signal, not proof that work is inactive. |
| Active sprint progress | Count of visible issues in the active sprint whose status category is Done divided by the total visible issues in that sprint. This is issue-count progress, not story-point progress. |
| Project health | A signal summary, not a forecast: “At risk” when at least one overdue unresolved issue exists; “Needs attention” when there is no overdue issue but at least one due-soon, blocked, or stale issue exists; otherwise “No current alerts.” |

If required fields are missing, the UI must show that a metric is unavailable rather than treating missing information as zero. Percentages should identify their denominator and reflect only issues visible to the current user.

## Read-only behavior

- MVP Jira calls use read operations only.
- The app does not create, edit, transition, assign, comment on, or delete Jira issues.
- Rovo recommendations are suggestions. No Jira write action or automatic follow-up is included.
- The app does not add scheduled triggers, background polling, or issue-data snapshots in the MVP.
- User-supplied or Jira-sourced text is untrusted input. Do not build a tool that executes instructions embedded in issue text.

## Rovo AI approach

- Use the Forge Bridge Rovo API to check whether Rovo is enabled and open the JiraPilot Forge Rovo agent with a contextual prompt.
- Pass a compact, bounded summary: selected project identifiers, metric totals, and a small set of issue keys and summaries that support the risks. Do not include comments, full descriptions, or unrelated personal data by default.
- Ask Rovo to separate observations from recommendations and cite Jira issue keys for evidence.
- The Bridge API opens the Rovo sidebar and does not return the agent response to the Custom UI. Therefore, the MVP's dashboard summary is deterministic, while AI-generated narrative appears in Rovo chat.
- Rovo usage consumes the customer's organization-level Rovo credit pool. If inline AI text in the dashboard is later required, evaluate Forge LLM separately; that adds a paid token service and manifest change.

## Limitations and handling

- **Permissions:** The project list and issue set are limited to what the current user can browse. Issue-level security may make the returned issue set incomplete from a project-wide perspective.
- **API pagination and rate limits:** Project and issue searches must handle pagination. Handle `401`, `403`, `429`, transient failures, and partial results without presenting them as complete data.
- **Search freshness:** Jira search results may not reflect very recent updates immediately. Display a refresh time and avoid claiming real-time consistency.
- **Workflow variation:** Status names and resolution practices differ by project. Use Jira status categories and resolution fields for core definitions; do not equate status labels across projects without configuration.
- **Due dates:** Many issues have no due date. They do not count as overdue or due soon, and missing dates must not be interpreted as on-time delivery.
- **Sprints:** Sprint metrics require Jira Software board and sprint data visible to the user. Kanban projects and projects without accessible boards have no sprint progress metric.
- **Historical trends:** Velocity, scope change, and trend comparisons need historical snapshots. They are out of MVP scope.
- **AI quality:** Rovo may produce incomplete or incorrect recommendations. Keep deterministic metrics visible and make recommendations traceable to source issue keys.
- **AI availability:** Rovo may be disabled or unavailable for a tenant. The dashboard must remain useful without it.
- **Privacy:** Do not log full Jira responses or AI prompts. Make the Rovo data handoff understandable to users.

## Deferred features

- Inline LLM summaries in the dashboard.
- Historical snapshots, velocity, and scope-change trends.
- Scheduled or event-driven reporting.
- Jira issue creation, updates, workflow transitions, or automated actions.
- Configurable health scoring and custom workflow mappings.
- Persistent report history or broad issue-data caching.
