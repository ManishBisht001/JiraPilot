# JiraPilot Privacy Policy

**Effective date:** 22 December 2026  
**Last updated:** 22 December 2026

This Privacy Policy explains how JiraPilot handles information when it is used inside Jira Cloud. JiraPilot is an Atlassian Forge app. Atlassian provides the Jira platform, Forge app runtime and, when the AI Assistant is used, the Atlassian-hosted AI service.

## 1. Who is responsible

JiraPilot is provided by its app publisher. For privacy questions or requests about JiraPilot, contact [Manish19972005@gmail.com](mailto:Manish19972005@gmail.com).

Jira and Forge are Atlassian services. Information processed by those services is also subject to the applicable Atlassian terms and privacy materials. This Policy describes JiraPilot’s behavior; it does not set or guarantee Atlassian’s retention or processing rules.

## 2. Information JiraPilot accesses and processes

JiraPilot reads information from Jira using the permissions declared for the app and the access available to the current Jira user. Its Jira permissions are read-only. Depending on the view and the data available, the app processes:

- Project identifiers, keys, names and category/type information.
- Issue identifiers and keys, project references, summaries, status, priority, due dates, resolution and update dates, issue links, issue type and creation dates.
- Sprint and board identifiers and metadata, including names, state, goals and dates.
- Sprint changelog entries used to calculate sprint burndown. Jira changelogs can include the author’s account ID and profile attributes such as display name or avatar information, as well as change timestamps and changed fields.
- Derived dashboard metrics, such as total, unresolved, completed, overdue, due-soon, blocked, stale, velocity and burndown values.

The app uses issue identifiers and keys within its Jira views and calculations. The dashboard displays selected issue information, including issue keys and summaries. Changelog author details are not used in the burndown result; the calculation uses relevant timestamps and status or sprint changes.

## 3. AI Assistant information

The AI Assistant makes a request only after a user selects **Send**, **Continue response** or a retry control. The request can include:

- The user’s current question and up to eight recent conversation messages.
- Aggregate Jira metric values and their completeness status.
- A project-scope label and metric definitions needed to explain those values.

JiraPilot does not intentionally add raw Jira issue descriptions, comments, issue keys or people fields to the AI context. However, anything a user types into a question or conversation can be sent as typed, and AI responses may repeat or transform information from that text. Input checks block some common patterns, but they cannot detect every name, personal detail, confidential item or credential. Do not enter personal or confidential information, Jira issue text, credentials or other material that should not be sent to the AI service.

The request is processed by Atlassian-hosted Forge AI. The AI response is returned to JiraPilot for display. Atlassian’s handling of these requests is governed by Atlassian’s applicable terms and privacy information, including its [Privacy Policy](https://www.atlassian.com/legal/privacy-policy) and [AI data contribution information](https://www.atlassian.com/trust/ai/data-contribution/faqs). This app code does not establish the AI service’s retention period or all of its processing settings.

## 4. How information is used

JiraPilot uses the information described above to:

- Display project, issue, sprint and analytics views.
- Calculate dashboard metrics, blocker relationships, sprint burndown and team velocity.
- Answer user-requested questions about aggregate Jira metrics through the AI Assistant.
- Diagnose AI request outcomes and failures using limited technical metadata.

JiraPilot does not use the accessed Jira information for advertising or app-controlled analytics. No advertising or analytics service is configured in the app source.

## 5. Logs and technical information

The backend writes AI request diagnostics such as a generated request reference, outcome, duration, response status, sanitized error names/codes, finish reason and token counts. The diagnostic logger does not receive or write the question, conversation history, Jira metric payload or raw Jira records. The app source contains no other application logging path for Jira or chat content.

Atlassian may process platform and service logs under its own policies. JiraPilot does not control Atlassian’s platform-level logging or retention.

## 6. Storage and retention

JiraPilot has no app-managed database, Forge persistent storage, browser local storage, session storage or server-side cache in the inspected source. It does not maintain a durable personal-data database.

Jira data and conversation messages are held in browser memory while the relevant app views are mounted. The assistant’s full displayed conversation remains in the current page state while the assistant is open; JiraPilot does not apply an age-based expiry timer. Leaving the assistant view or ending the page session clears that component’s in-memory state through normal app lifecycle behavior. The app does not promise a fixed retention period for memory that remains in an open page.

Sprint changelog responses are temporarily held in browser memory for burndown calculation. The app reduces the data to timeline values and does not save the raw changelog author information in its resulting burndown state. No separate server cache or persistent copy is created by JiraPilot.

The retention of data handled by Jira, Forge or Atlassian-hosted AI is controlled by Atlassian’s services and applicable Atlassian terms, not by a JiraPilot retention timer.

## 7. Access, choices and requests

JiraPilot’s Jira reads are subject to the current user’s Jira access and project permissions. Users should avoid entering personal or confidential information in the AI Assistant. Users can clear the in-memory assistant conversation by leaving the assistant view or ending the page session.

Requests concerning Jira content should be directed to the relevant Jira administrator or handled through Jira. For a question about JiraPilot’s handling, contact [Manish19972005@gmail.com](mailto:Manish19972005@gmail.com). Requests concerning information processed by Atlassian services may also need to be directed to Atlassian through its privacy channels.

## 8. Security

JiraPilot uses Forge and user-authorized Jira reads and declares read-only Jira scopes. It minimizes the fields used for its views and sends aggregate metrics rather than raw issue records to the AI Assistant. No security certification or particular security outcome is claimed by this Policy.

## 9. Changes to this Policy

This Policy may be updated when JiraPilot’s data practices change. The date at the top will show the latest update. Material changes should be communicated through the app or its distribution page where available.

## 10. Contact

Privacy questions about JiraPilot: [Manish19972005@gmail.com](mailto:Manish19972005@gmail.com).

