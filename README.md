# JiraPilot – AI Project Manager

JiraPilot is an Atlassian Forge app for Jira project visibility. Its planned MVP is a read-only global dashboard that combines real Jira project and issue data with portfolio analytics, overdue work detection, sprint insights, and Rovo-assisted project summaries and recommendations.

## Current state

The repository is a Jira global page built with **Forge Custom UI and React**. It is not a UI Kit app. Phase 2 reads projects and issues directly from Jira through Forge Bridge; sprint APIs and Rovo integration remain planned for later phases.

## Architecture

- `manifest.yml` declares the Jira global page, the static frontend resource, the existing starter resolver, and the `read:jira-work` scope.
- `static/hello-world/` contains the React Custom UI app and its independent npm package and lockfile.
- `static/hello-world/src/api/jiraClient.js` calls the Jira project search and enhanced JQL issue search endpoints using `requestJira` from `@forge/bridge`.
- `static/hello-world/src/hooks/useJiraDashboardData.js` paginates project and issue searches, handles refresh and request states, and coordinates verified blocker lookups.
- `static/hello-world/src/data/normalizeJiraData.js` maps Jira responses into dashboard data and calculates explainable health signals.
- Frontend Jira requests run as the current user. The user's Jira permissions and the app's declared scopes both apply.
- `src/index.js` still contains an unused starter resolver. The Jira dashboard does not invoke it; it is not used to make Jira requests.
- Use the resolver for backend-only responsibilities such as secure settings, storage, or AI integrations. Keep credentials out of frontend assets.
- Rovo integration is planned as an optional action that opens a contextual Rovo conversation. The Forge Bridge Rovo API opens the chat sidebar; it does not return the conversation response to the dashboard.

## Requirements

- Node.js and npm for both package directories.
- Forge CLI access, authenticated with `forge login` when needed, and an Atlassian Jira development site for end-to-end testing and deployment.
- Access to the Jira projects and issues the app is expected to display.

## Setup

Install the backend and frontend dependencies from their respective package directories:

```powershell
# From the JiraPilot repository root
npm ci

# Install the Custom UI frontend dependencies
Set-Location static/hello-world
npm ci
```

If lockfiles need to be updated after an approved dependency change, use `npm install` in the package directory that owns the dependency and review the resulting lockfile. Do not add a dependency just to implement a feature already covered by the existing stack.

## Development workflow

1. Start the Custom UI development server from `static/hello-world`:

   ```powershell
   npm start
   ```

2. In a separate terminal, start the Forge development tunnel from the JiraPilot repository root:

   ```powershell
   forge tunnel
   ```

   Use an installed development app and site to exercise Forge Bridge and Jira APIs in Jira context. A plain browser preview without the Forge tunnel does not provide the Jira request context. Run all other Forge CLI commands from the repository root as well.

3. Build the production frontend bundle from `static/hello-world`:

   ```powershell
   npm run build
   ```

   The output is `static/hello-world/build`, which is the resource path declared in `manifest.yml`.

4. Validate the Forge app from the repository root:

   ```powershell
   forge lint
   ```

5. After code changes are reviewed and ready, deploy to development:

   ```powershell
   forge deploy --non-interactive --e development
   ```

6. Install the app on a Jira site when needed:

   ```powershell
   forge install --non-interactive --site <site-url> --product jira --environment development
   ```

   When a later change adds scopes or egress permissions, deploy the manifest change and then upgrade the installation.

## MVP scope

The approved MVP definition and metric rules are in [`docs/MVP_SCOPE.md`](docs/MVP_SCOPE.md). It covers visible projects, read-only project and issue analytics, overdue work, sprint insights, and a Rovo chat handoff.

## Checks and limitations

- No automated test script is currently defined in the frontend package. Validate frontend changes with the production build and validate manifest changes with `forge lint`.
- Jira results are limited by the current user's Jira permissions, issue security, available fields, and API pagination or rate limits.
- Overdue, due-soon, and stale date ranges are evaluated by JQL in the current user's Jira context. Large projects require multiple paginated reads; incomplete responses are marked rather than treated as zero.
- Blocked counts include only issues whose incoming blocking link and unresolved blocker can both be verified. Unavailable linked issues make the count incomplete.
- Sprint insights depend on accessible Jira Software boards and sprint data and are not connected in Phase 2. Rovo is also not connected yet.
- The unused starter resolver logs its request and returns static text. The dashboard does not call it; avoid logging full Jira or AI payloads if backend behavior is added later.

## Forge references

- [Forge Custom UI](https://developer.atlassian.com/platform/forge/extend-ui-with-custom-options/)
- [Forge resolver](https://developer.atlassian.com/platform/forge/runtime-reference/forge-resolver/)
- [Forge Bridge `requestJira`](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/requestJira/)
- [Forge Bridge Rovo API](https://developer.atlassian.com/platform/forge/apis-reference/ui-api-bridge/rovo/)
- [Forge manifest permissions](https://developer.atlassian.com/platform/forge/manifest-reference/permissions/)
