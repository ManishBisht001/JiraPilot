# JiraPilot Final QA Report

## Scope and result

This QA pass continued the existing uncommitted Phase 2.5 work. It did not deploy, commit, push, modify Jira data, or add Jira scopes. Earlier worktree changes were retained.

| Area | Result | Evidence |
|---|---|---|
| Metric reasoning | **PASS locally** | Complete overlap bounds are derived deterministically. `Total=19`, `Unresolved=19`, and `Completed=2` yields an exact overlap of 2. Partial, unavailable, zero, bounded, inconsistent, and independent counts have regression coverage. Jira calculations were not changed. |
| Markdown | **PASS locally** | React renderer tests cover headings, bold, inline code, ordered/unordered lists, paragraphs, tables, split table blocks, malformed tables, and inert raw HTML. |
| Continue and Retry | **PASS locally; live cause not fully attributable** | Tests cover complete/incomplete finish reasons, max tokens, empty output, service errors, manual retry, duplicate/no-progress output, multiple chunks, split words, repeated paragraphs, timeout release, late response preservation, stale scope results, and composer recovery. A focused regression captures the exact incomplete → repeated continuation → manual retry flow and proves the request includes the original question and accumulated answer. The exact upstream cause of the installed-app incident could not be confirmed without Forge logs. |
| Responsive behavior | **PASS in automated chart/CSS tests; visual/browser test blocked** | Three chart components were tested at 320, 360, 375, 400, 768, 1024, and 1366px. CSS tests cover shrinkable roots, wrapping sprint selectors, and contained table scrolling. The browser sandbox could not connect to the Windows-hosted dev server, so there is no full-page or installed-app viewport pass. |
| Jira feature regression | **PASS in existing local suites; live tenant not retested** | Existing tests cover Jira request pagination/errors, issue normalization, blocker-link direction, project completeness, sprint progress, burndown reconstruction, and velocity averages. Reports remain clearly marked unavailable/planned. |
| Security and data boundaries | **PASS by source review** | Manifest declares only read scopes. No Jira write scope, `asApp()`, unsafe HTML insertion, or secret literal was found. A Jira bulk changelog read uses HTTP POST syntax but retrieves data and does not mutate Jira. |

## Continue/Retry root cause review

The frontend Continue handler invokes `generateAssistantResponse`; the resolver passes that payload to `assistantService.generateAssistantReply`, which builds the Forge LLM `chat()` messages. The continuation payload includes the original question, prior chat history, and full accumulated answer. A repeated provider response is preserved once and leaves the answer marked incomplete; the UI does not append duplicate text or call it complete. The code-level weakness was prompt ambiguity: broad system guidance to answer every requested section could conflict with a generic continuation instruction. Continuation mode now explicitly treats the prior assistant message as already delivered and immutable; a manual no-progress retry explicitly says not to reproduce any prior sentence, heading, row, or list item. The retry control is labeled `Retry continuation`.

The backend marks the response complete only when `finish_reason` is exactly `end_turn`. Empty provider responses remain retryable; provider failures are classified as rate limit/quota, authorization, configuration, timeout, or service failure. There are no automatic retries because an upstream request may continue after a timeout and a manual retry can incur another charge. These changes strengthen the request context and regression coverage; they cannot guarantee that a model will never repeat text. The exact provider behavior in the installed v4.7.0 environment remains unverified without Forge logs.

The frontend used a 23-second `Promise.race` watchdog. If the browser deadline won and the same resolver invocation later returned useful text, the old path ignored that result. This is a confirmed code path that can present a timeout and Retry even though the resolver later produced an answer. The panel now preserves a late useful response unless a newer request or selected Jira scope supersedes it. Pending responses are invalidated on scope change and panel unmount. Composer recovery and preservation of accumulated answer text are covered by local tests.

The earlier v4.6.0 live failure and current v4.7.0 provider behavior remain **unverified**. `forge logs` could not run because this CLI is not logged in. The issue could not be reproduced against the installed app because deployment was prohibited. No claim of live Forge AI success is made here.

## Files changed in this pass

- `static/hello-world/src/components/AIAssistantPanel.js` — late response preservation, request invalidation, and continuation-specific retry label.
- `static/hello-world/src/components/AIAssistantPanel.test.js` — exact repeated-incomplete continuation reproduction, context preservation, no-duplicate behavior, retry recovery, late/stale response, and Markdown boundary cases.
- `src/assistantService.js` — explicit continuation and duplicate-retry instructions that align with the system prompt.
- `src/assistantService.test.cjs` — captured initial, repeated, and manually retried provider requests with original question and accumulated answer assertions; unavailable, zero, independent, and short/medium/maximum question cases.
- `static/hello-world/src/components/responsiveCharts.test.js` — all requested viewport widths for the three responsive charts and CSS layout contracts.
- `README.md`, `docs/MVP_SCOPE.md`, and `docs/PHASE_2_5_CRITICAL_QA.md` — updated behavior and verification boundaries.
- `docs/ARCHITECTURE.md`, `docs/DEMO_GUIDE.md`, and `docs/KNOWN_LIMITATIONS.md` — architecture, Codegeist walkthrough/script, and limitations.
- `docs/FINAL_QA_REPORT.md` — this report.

The worktree also contains earlier uncommitted Forge LLM, metric, Markdown, and responsive implementation changes. They were retained; this pass did not edit the manifest or package dependency files.

## Checks

- Root `npm test`: **25 passed, 0 failed**.
- Frontend `npm test -- --watchAll=false --runInBand`: **75 passed across 8 suites**.
- Frontend `npm run build`: **passed**. Create React App warned that `caniuse-lite` is 18 months old.
- `forge lint`: **blocked** by `[NOT_LOGGED_IN]`. No manifest pass is claimed.
- `forge logs`: **blocked** by `[NOT_LOGGED_IN]`; live invocation diagnostics were unavailable.
- `git diff --check`: **passed**; Git emitted only Windows line-ending conversion notices.
- Offline dependency audits for root and frontend: **0 vulnerabilities reported**.
- Responsive browser test: **blocked** because the in-app browser could not reach `localhost:3000` or the Windows dev server's LAN address. The React dev server itself compiled successfully.
- Secret scan: **no matching credential/private-key patterns found** in source and documentation.

## Deployment command for later use

After Forge CLI login and review, run these commands from Windows PowerShell:

```powershell
Set-Location C:\Users\manis\OneDrive\Documents\Project\JiraPilot\static\hello-world
npm run build
Set-Location ..\..
forge lint
forge deploy --non-interactive --e development
```

This QA pass made no Jira permission changes. No installation upgrade is required for these code changes. Deployment was not run.
