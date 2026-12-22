# JiraPilot Codegeist Demo Guide

## Story

Jira teams often need to move between projects, issue lists, boards, and sprint history to understand delivery signals. JiraPilot brings visible project and sprint metrics into one read-only view, labels incomplete data, and lets a user ask Atlassian-hosted AI to explain the verified aggregate numbers.

Use the values visible in the selected Jira scope during the demo. Do not quote fixed issue counts or claim historical completeness unless the app currently shows those facts as verified.

## Walkthrough

1. **Dashboard:** Show visible project health, issue totals and operational signals, recent issues, and active sprint progress. Explain that “Live Jira data” is scoped to the signed-in user's access.
2. **Project Analytics:** Select a project and explain Total, Unresolved, Done-category, Overdue, and Due Soon. Show the completeness state and the resolution-date distribution caveat.
3. **Sprint:** Choose a Scrum board and sprint. Show active sprint issue-count progress and sprint issues; explain that this is not story-point progress.
4. **Burndown:** Show a chart only when Jira membership and status history can be reconstructed. If unavailable, explain that JiraPilot withholds unverified history instead of filling gaps.
5. **Team Velocity:** Show visible Done-category counts for closed sprints, the mean, and the displayed sample size. Note that partial sprints are excluded from the verified average.
6. **Blocker Analytics:** Explain that a blocker count needs an explicit Jira issue-link direction and verified unresolved linked issue data. A status label containing “blocked” is not enough.
7. **AI Assistant:** Send a question such as “Explain all dashboard metrics and their definitions.” Then ask “Why can Unresolved and Completed counts overlap?” For a long answer, demonstrate Continue and show that the original question and accumulated answer remain. Mention that answers use aggregate data only.
8. **Architecture and safety:** Explain current-user Jira reads through Forge Bridge, the resolver's Forge LLM call, no Jira write scopes, and no app persistence of Jira snapshots or chat.
9. **Future scope:** Reports, exports, saved snapshots, scheduled summaries, and Rovo Chat integration are future work.

## 3–5 minute script

**0:00–0:30 — Introduction**

“JiraPilot gives project managers one view of the Jira signals they normally gather from separate project and sprint pages. It is read-only and labels incomplete information instead of treating it as zero.”

**0:30–1:15 — Dashboard**

“This overview shows the project scope available to my Jira account. I can scan visible issue counts, due-date signals, verified blockers, and recent work. Project health is a rule-based summary of explicit signals, not a prediction or a score.”

**1:15–2:00 — Project Analytics**

“Here I can inspect the selected project’s totals. Unresolved means the Jira resolution field is empty; Completed means the issue is currently in the Done status category. These dimensions can overlap, so the two counts do not have to add up to Total. The chart is limited to the current Done cohort and is not an all-time completion history.”

**2:00–3:00 — Sprint and delivery history**

“I can choose a Scrum board and a sprint. Progress is a count of visible issues currently in Done, not story points. The burndown is built from visible issue history; if that history cannot be checked, JiraPilot shows an unavailable state rather than inventing a curve. Team Velocity shows closed sprint counts and the sample behind its average.”

**3:00–3:35 — Blockers**

“Blockers come from explicit Jira issue links and verified resolution state. JiraPilot distinguishes an issue that is blocked from an unresolved linked issue doing the blocking.”

**3:35–4:30 — AI Assistant and trust**

“The assistant receives aggregate metrics and my question, not issue descriptions or comments. It can explain metric relationships, including mathematically implied overlap. It can continue a long response while preserving the previous answer; if Forge AI returns an incomplete response, the UI keeps it marked incomplete until `end_turn` confirms completion.”

**4:30–5:00 — Close**

“The product is built on Forge Custom UI and uses current-user Jira reads. It does not modify Jira. Saved reports, exports, and scheduled summaries are future scope.”
