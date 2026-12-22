# JiraPilot Architecture

## Product shape

JiraPilot is a Jira Cloud global page implemented as an Atlassian Forge Custom UI. The React frontend is built from `static/hello-world` and served from `static/hello-world/build`. Forge Bridge calls Jira REST APIs as the signed-in user. The Forge resolver handles only the optional AI request; it does not read or write Jira data.

## Runtime components

| Component | Responsibility |
|---|---|
| `manifest.yml` | Declares the `jira:globalPage`, Custom UI resource, resolver function, Forge LLM module, runtime, and Jira read scopes. |
| `static/hello-world/src/api/jiraClient.js` | Wraps current-user Jira requests, timeouts, error normalization, and Jira pagination. |
| `static/hello-world/src/hooks/useJiraDashboardData.js` | Loads visible projects, selected-scope aggregate queries, recent issues, and explicitly linked blocker verification. |
| `static/hello-world/src/hooks/useJiraSprintData.js` | Loads Scrum boards, sprints, visible sprint issues, changelogs, and board-specific velocity inputs. |
| `static/hello-world/src/data/` | Holds pure metric normalization, sprint progress, burndown reconstruction, and velocity calculations. |
| `static/hello-world/src/components/` | Renders the dashboard, analytics, sprint views, tables, charts, assistant, and loading/error/empty states. |
| `src/index.js` | Defines the `generateAssistantResponse` resolver and passes the payload to the AI service. |
| `src/assistantService.js` | Validates chat input and metric completeness, derives safe deterministic metric relationships, calls Forge `chat()`, and returns safe outcome codes. |

## Jira data flow

1. The Custom UI calls Jira through `requestJira` in Forge Bridge as the current user.
2. Independent read queries load totals, unresolved issues, Done-category issues, due-date and stale signals, recent issues, and sprint data.
3. The frontend normalizes those responses and keeps incomplete or unavailable values distinct from zero.
4. Components show the scope, visible results, and relevant completeness or history limitations.

The queries are not an atomic snapshot. Jira permissions, issue security, pagination, rate limits, workflow configuration, or changing data can make a result partial. JiraPilot does not write to Jira and does not store issue snapshots.

## AI request flow

1. The user explicitly selects Send. The browser-session chat history and an allowlist of aggregate metric values and completeness flags are passed to `invoke('generateAssistantResponse', payload)`.
2. The resolver validates message lengths, common sensitive-data patterns, metric types, known subset constraints, and the required continuation answer. It does not accept raw Jira issue records from JiraPilot's UI data flow.
3. For complete Total, Unresolved, and Completed counts, the service calculates inclusion-exclusion overlap bounds. It gives the model an exact overlap only when the lower and upper bounds agree.
4. The resolver calls Atlassian-hosted Forge LLM `chat()` with `claude-haiku-5-5`, up to 1,200 completion tokens, and a 20-second soft deadline.
5. Only `finish_reason: end_turn` marks the answer complete. Other finish reasons remain incomplete. Empty responses and failures return safe error codes.
6. The frontend preserves the original question and accumulated answer. Continue and Retry are user-triggered requests; there are no automatic retries. Continuation joins word boundaries and removes repeated paragraphs or table/list prefixes. A late resolver answer is kept unless a newer request or project scope has superseded it.
7. Assistant text is rendered as React elements for supported Markdown. Raw HTML remains text; no `dangerouslySetInnerHTML` is used.

The browser chat is session-only and is not persisted by JiraPilot. Forge LLM prompts include the user's typed question and recent chat. Users should keep personal and confidential data out of those messages.

## Metric dimensions

- **Total:** unique visible issues in the selected project scope.
- **Unresolved:** visible issues with an empty Jira resolution. This is independent of status category.
- **Completed:** visible issues currently in Jira's Done status category. It is not an all-time completion total.
- **Overlap:** these counts can intersect. When all three complete counts are known, the overlap range is `max(0, unresolved + completed - total)` through `min(unresolved, completed)`.
- **Sprint progress and velocity:** visible issue counts by current Done category, not story points.
- **Burndown:** reconstructed from verifiable sprint membership and status history; missing history suppresses the chart.

Full definitions and caveats are in [MVP_SCOPE.md](MVP_SCOPE.md).

## Security and permissions

- The manifest grants read scopes only: Jira work, board scope, projects, sprints, issue details, and JQL.
- Jira calls use current-user authorization and remain subject to Jira access and issue security.
- JiraPilot performs reads only. Jira's bulk changelog retrieval operation uses HTTP `POST` request syntax, but the operation retrieves data and does not mutate Jira issues.
- The resolver does not call Jira REST APIs or use `asApp()`.
- No Jira write scope, external AI API key, external service, storage, or background polling is configured.
- Logs contain request IDs, durations, sanitized error identifiers, finish reasons, and token counts. They exclude prompts, chat, Jira content, raw provider errors, and stacks.
- The renderer treats generated and Jira-originated text as untrusted input.

## Build and deployment

Run the checks in the repository root and `static/hello-world`. To prepare a development build from PowerShell:

```powershell
Set-Location C:\Users\manis\OneDrive\Documents\Project\JiraPilot\static\hello-world
npm run build
Set-Location ..\..
forge lint
forge deploy --non-interactive --e development
```

Deployment is deliberately excluded from this QA work. A code-only deployment does not require `forge install --upgrade`; an installation-affecting manifest change such as a scope change does. See [README.md](../README.md) for setup and test commands.
