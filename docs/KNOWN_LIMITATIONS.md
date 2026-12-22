# JiraPilot Known Limitations

## Jira data and metrics

- Results include only projects and issues visible to the signed-in Jira user. Issue security and product access can reduce the visible scope.
- Dashboard queries run independently rather than as one Jira snapshot. Concurrent Jira changes can make aggregates disagree; the AI consistency guard blocks known subset contradictions but cannot diagnose their cause.
- Pagination, missing fields, rate limits, API failures, and Jira freshness can produce partial or unavailable values. An unavailable value is not a zero.
- Jira workflows can use status categories and resolutions differently. JiraPilot's Unresolved metric is based on empty resolution; Completed is based on current Done status category. They can overlap.
- Overdue and Due Soon use Jira JQL date functions. Due soon includes today through seven days from today.
- Project resolution-date distribution uses issues currently in Done. It does not reconstruct all historical completions or reopened issues.
- Sprint progress and velocity are visible issue counts, not story points or historical sprint-end snapshots.
- Burndown needs verifiable sprint membership and status history. JiraPilot does not interpolate unavailable issue history.
- Large boards may take longer to load closed sprint issues or can encounter Jira rate limits. The velocity average uses up to six fully verifiable recent closed sprints.
- Saved reports, exports, scheduled summaries, and Rovo Chat integration are not implemented.

## AI Assistant

- The assistant receives aggregate metrics, the typed question, and recent browser-session conversation. It does not inspect individual Jira issues and cannot provide issue-level root-cause analysis.
- Model output can be inaccurate. Verify decisions against Jira.
- Each request has a 1,200-token output cap. Incomplete answers can be continued manually; only `end_turn` marks completion.
- A non-streaming Forge LLM `chat()` call does not expose text to the UI while the request is pending. If the call returns an incomplete text response, the text is retained. If it fails or returns no text, no answer content can be recovered from that request.
- The backend uses a 20-second soft deadline and the UI has a 23-second watchdog. Forge LLM calls do not expose a documented cancellation option; an upstream call may finish after JiraPilot reports a timeout. A user-triggered retry can make another billable request. JiraPilot does not retry automatically.
- Continuation context is capped at 24,000 characters. Ask a narrower question if that limit is reached.
- Input checks reject common email, phone, Jira issue-key, and credential patterns, but cannot identify every kind of personal or confidential information.
- Forge LLM availability, rates, and quotas depend on current Atlassian configuration and can change.

## Verification boundaries

- The current local changes have not been deployed or live-tested in the installed Jira page. Local mocked tests do not establish live Forge or Atlassian AI behavior.
- Forge logs and `forge lint` were blocked in this environment because the CLI was not authenticated.
- A local React dev server compiled, but the available in-app browser could not connect to the Windows-hosted server. The supplied viewport widths have chart/CSS regression coverage; full-page browser layout and installed-app mobile checks remain unverified.
- The app has not been verified against every Jira permission profile, workflow, board, browser, or tenant configuration.
