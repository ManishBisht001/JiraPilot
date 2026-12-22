# JiraPilot Phase 2.5 Critical QA Fixes

## 1. AI metric reasoning

The resolver supplied metric definitions and told the model that Unresolved and Completed were independent, but it did not calculate the overlap implied by complete counts. That left the model free to claim the aggregates could not establish an overlap even when Unresolved equaled Total.

The resolver now derives inclusion-exclusion bounds for the overlap between Unresolved and Completed when Total and both subset counts are complete. It states an exact overlap only when the lower and upper bounds are equal. Partial or unavailable counts do not produce bounds. Jira metric queries and calculations were not changed.

## 2. Markdown rendering

Assistant messages were inserted into a plain paragraph, so Markdown syntax appeared verbatim. Assistant output now goes through a small React renderer for headings, bold text, inline code, tables, ordered and unordered lists, and paragraphs. Raw HTML is rendered as text; the renderer does not use `dangerouslySetInnerHTML`.

Each accumulated answer is rendered as one document after every continuation. Table rows, list items, and open bold markers are joined with the separators needed to keep their blocks intact. Wide assistant tables can scroll inside their message bubble.

## 3. Continue reliability

The backend already treated only `finish_reason: end_turn` as complete, with a 1,200-token response cap and a 20-second soft timeout under Forge's 25-second invocation limit. Other finish reasons remain incomplete. The frontend had no deadline around `invoke()`, so a lost bridge result could leave the form in its sending state indefinitely. Continuation merging also handled repeated whole words and paragraphs, but not partial words or Markdown block boundaries.

The frontend applies a 23-second client watchdog and surfaces a manual retry after the deadline. Source review found that a useful resolver result arriving after the bridge deadline was previously ignored. The component now preserves that late text unless a newer request or project scope has superseded it. Cleanup also invalidates outstanding responses when the panel unmounts or the selected Jira scope changes. The app does not retry automatically. Existing partial text and the original question remain available; manual retry reuses the preserved continuation context. The merger removes repeated paragraph and table/list prefixes, joins split-word suffixes, and keeps Markdown block boundaries readable. Complete status remains tied to the model's terminal `end_turn` finish reason.

The focused v4.7.0 follow-up traced the live path from the Continue button through Forge `invoke`, the `generateAssistantResponse` resolver, prompt assembly, and `chat()`. The continuation request already carried the original question and accumulated answer, but the system instruction to cover every requested section could pull against the generic continuation instruction. The prompt now explicitly says that prior assistant text has already been delivered and is immutable; manual retry after repeated output gives a stronger no-repetition instruction. The regression reproduces an incomplete initial response followed by the same incomplete chunk, then verifies one preserved copy, retained context, a distinct continuation prompt, and successful manual recovery. This verifies the local code path, not the behavior of the deployed model in Jira.

## 4. Mobile responsiveness

Analytics charts had fixed 520px and 620px minimum widths, causing horizontal chart scrolling on narrow screens. The Project Analytics, Sprint Burndown, and Team Velocity charts now measure their containers and use responsive SVG view boxes. Sprint selectors wrap into shrinkable fields. Page and grid containers can shrink to the viewport; issue and velocity tables retain scrolling inside their own wrappers, and full table values remain available when chart labels shorten on narrow screens.

## Verification

- Root tests: 25 passed.
- Frontend tests: 75 passed across 8 suites. Coverage includes all three chart view boxes at 320, 360, 375, 400, 768, 1024, and 1366px, assistant late/stale responses, retry recovery, and split Markdown tables.
- Frontend production build: passed. CRA warned that the installed `caniuse-lite` database is 18 months old.
- `git diff --check`: passed; Git emitted only line-ending conversion notices for the Windows working copy.
- `forge lint`: blocked because the local Forge CLI is not logged in (`[NOT_LOGGED_IN]`).
- The installed Jira page and all viewport widths were not visually verified: the in-app browser could not reach the Windows-hosted local dev server. Responsive and assistant behavior is covered by local tests, not claimed as a live or real-browser pass.
- No Jira data, scopes, or permissions were changed. No dependency was added.

## Deployment

After logging in to Forge, rebuild the Custom UI and deploy from the JiraPilot root:

```powershell
cd C:\Users\manis\OneDrive\Documents\Project\JiraPilot\static\hello-world
npm run build
cd ..\..
forge deploy --non-interactive --e development
```

No installation upgrade is required because this change adds no scopes or permissions.
