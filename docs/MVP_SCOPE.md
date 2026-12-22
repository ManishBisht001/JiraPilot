# JiraPilot Product Scope and Metric Definitions

## Purpose

JiraPilot is a read-only Jira global page for project health, issue analytics, and board-specific sprint delivery signals. Phase 3 Milestones 1–7 are implemented. The React Custom UI reads Jira data as the current user and presents verified metrics with explicit partial and unavailable states.

## Architecture and access model

- The app is an Atlassian Forge Jira **Custom UI with React**.
- `jira:globalPage` serves the built frontend from `static/hello-world/build`.
- The frontend uses Forge Bridge `requestJira`; Jira permissions and issue-level security apply.
- The backend resolver serves the AI Assistant request and does not access Jira. Jira reads remain in the Custom UI through Forge Bridge.
- The app does not use app-level Jira access, storage, external analytics, or write operations.
- Declared scopes are limited to reads for Jira work, projects, JQL, boards, sprint data, and issue details.
- The Forge `llm` module enables Atlassian-hosted Claude models without adding Jira scopes or requiring an external API key.

## Implemented features

1. **Dashboard:** Visible project health, unresolved work, overdue and due-soon issues, verified blockers, recent issues, and active sprint progress.
2. **Project analytics:** Total, unresolved, current Done-category, overdue, and due-soon issue counts in the selected project scope.
3. **Project health:** Unresolved, overdue, due-soon, stale, unresolved blocker, and affected unresolved issue counts with transparent reasons.
4. **Scrum boards and sprints:** Board and sprint selection, active sprint issue lists and progress, closed-sprint team velocity, and a Jira-history-based burndown when it can be verified.
5. **Partial-data handling:** Incomplete pagination, missing required fields, inaccessible linked issues, and API failures are represented as partial, unavailable, or error states rather than fabricated zeros.
6. **AI Assistant:** After an explicit Send action, the app sends an allowlisted aggregate metric payload with per-metric completeness, the user's question, and up to eight recent chat messages to Atlassian-hosted Forge LLMs. Missing values are marked unavailable, and partial numeric values are identified as lower bounds. The Jira-derived payload contains no raw issue text, issue keys, assignee fields, project names, or diagnostic notes. The user-authored question and recent conversation are sent as typed, so users must not paste Jira issue text or confidential/personal data.

The AI Assistant uses Forge LLMs; it is not an integration with Rovo Chat. JiraPilot does not persist the chat. Common email, phone, issue-key, and credential patterns are rejected in chat text, but automatic checks cannot identify every kind of personal information; users should not enter names or confidential information. AI responses may be inaccurate. Saved reports and exports are not implemented.

## Metric definitions

| Metric | Definition |
|---|---|
| Total issues | Issues visible to the current user in the selected project scope. |
| Unresolved issue | An issue whose Jira `resolution` is empty, regardless of its status category. |
| Completed issue | An issue currently in the Jira Done status category. This is not an all-time completion count. |
| Metric overlap | Unresolved and Done-category counts are independent and may overlap when a Done issue has an empty resolution. They are not disjoint sets and must not be added as though they partition Total. |
| Overdue | An unresolved issue with a due date before today in Jira's JQL date context. Issues due today are not overdue. |
| Due soon | An unresolved issue due today through seven days from today, inclusive. |
| Stale | An unresolved issue whose `updated` timestamp is earlier than `startOfDay("-14d")`. It is an attention signal, not proof that work is inactive. |
| Blocked issue | A visible unresolved issue with an explicit Jira link direction describing it as blocked by another issue, where the linked issue is visible and has an empty resolution. Status text is not used to infer a blocker. |
| Unresolved blocker | A distinct visible linked issue with an empty resolution that blocks at least one visible unresolved issue. In project health, it is attributed to each affected issue's project; affected issue counts are deduplicated by issue key. |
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
- There are no Jira write scopes, third-party external services, background polling, or persisted issue-data snapshots. The optional Forge LLM call is Atlassian-hosted and runs only after an explicit user action.
- Jira text is displayed as untrusted content; issue text is not executed as instructions.
- Forge LLM requests are made only after the user selects Send. The user's question and recent chat are sent along with selected-scope aggregate counts to Atlassian-hosted AI. No Jira write operation or write scope is used.

## Forge LLM configuration and cost

- The manifest declares the `llm` module for the Claude model family; the resolver uses the documented `claude-haiku-5-5` model ID through `@forge/llm` 1.1.2.
- No external API key or Jira scope is required for the LLM call. The LLM module is an installation-affecting manifest change that triggers a major app version and administrator review/approval for existing installations.
- Forge LLM usage can incur charges for the app developer and is subject to model rates and quotas. Rates, model IDs, and quota rules can change; check [current Forge LLM pricing](https://developer.atlassian.com/platform/forge/runtime-reference/forge-llms-api-pricing/) before release.

## AI response reliability and diagnostics

- Each chat request allows up to 1,200 completion tokens and uses a 20-second soft deadline. Standard Forge UI resolver invocations have a 25-second runtime limit; the LLM service's longer inference allowance does not extend a synchronous UI resolver.
- The chat SDK does not expose a documented cancellation parameter. A soft-timed-out request may still finish upstream. The app never retries automatically; an explicit user retry can make another billable request.
- The resolver checks `finish_reason` and treats only `end_turn` as complete. For an incomplete answer, the UI retains the original question and accumulated answer, sends an explicit continuation request with instructions not to repeat prior content, removes repeated paragraphs and table/list prefixes, and merges the new text at sentence and word boundaries. If a continuation adds nothing, the existing answer is preserved and the user can retry with a stronger non-repetition instruction. Timeout and API failures also preserve the answer for manual retry. Accumulated continuation context is bounded at 24,000 characters; output is never silently truncated.
- The frontend watchdog releases the composer on a bridge timeout. If that same invocation later returns useful text, JiraPilot displays it unless the user has already started a newer request or changed the selected Jira scope. Scope changes and panel unmounts invalidate pending responses. The app never retries automatically.
- Safe logs contain duration/outcome, numeric status when available, sanitized error name/code, request/trace ID, finish reason, and token usage. Prompts, chat history, Jira content, raw error messages, and stack traces are excluded.
- The AI receives explicit metric definitions and overlap rules. A deterministic guard blocks known subset-count contradictions from being sent to the model; independent Jira queries are not an atomic snapshot, so a blocked discrepancy needs refresh and verification rather than an AI-generated cause.

## Limitations

- Counts are limited to projects and issues the current user can browse. Issue security can make visible project totals lower than the site's total.
- Jira search freshness, pagination limits, rate limiting, and request failures can produce partial results.
- Workflow status categories and resolution practices vary between projects. Core completion checks use Jira status categories and resolution data, not status names.
- Due-date ranges are evaluated by Jira JQL and its date context. Issues without due dates are not counted as overdue or due soon.
- Sprint data requires accessible Jira Software boards, sprint data, and issue history. Visible issue counts are not story points.
- The project resolution-date distribution cannot include currently reopened issues without complete project history.
- The Team Velocity view loads each closed sprint's visible issue pages on the selected board, with limited parallel requests; large boards can take longer or encounter Jira rate limits.
- The AI Assistant only interprets aggregate metrics and cannot inspect individual issues. It may produce inaccurate text and should not be treated as a source of truth.
- The per-request 1,200-token completion limit can still be reached; such output is marked incomplete and can be continued manually. If accumulated answer context reaches 24,000 characters, the user must ask a narrower question.
- A timed-out upstream request may still complete. Explicit retry can incur another charge; there is no automatic retry.
- The client cannot display text while Forge `chat()` is still pending because this resolver uses a non-streaming request. A late result is preserved when received, but no text can be recovered if the Forge LLM call returns no content or fails before returning.
- User input checks block common email, phone, Jira issue-key, and credential patterns but cannot identify every kind of personal information. Users must not include names, personal information, or confidential text in their messages.
- Forge LLM usage is billed to the app developer and is subject to model rates and hourly quotas.
- Live Forge logs were not accessible in the local QA environment, and the latest working-tree AI and responsive fixes have not been retested in the installed Jira page.
- Rovo Chat integration, saved reports, exports, and scheduled weekly reporting remain future work.
