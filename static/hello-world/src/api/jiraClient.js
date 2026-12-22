import { requestJira } from '@forge/bridge';

const PROJECT_PAGE_SIZE = 50;
const ISSUE_PAGE_SIZE = 100;
const BOARD_PAGE_SIZE = 50;
const SPRINT_PAGE_SIZE = 50;
const MAX_PAGE_REQUESTS = 1000;
const REQUEST_TIMEOUT_MS = 30_000;

export class JiraApiError extends Error {
    constructor(message, { status = null, kind = 'api', cause = null } = {}) {
        super(message);
        this.name = 'JiraApiError';
        this.status = status;
        this.kind = kind;
        this.cause = cause;
    }
}

export class JiraPartialResultError extends Error {
    constructor(message, items, cause = null, reason = null) {
        super(message);
        this.name = 'JiraPartialResultError';
        this.items = items;
        this.cause = cause;
        this.reason = reason || {
            code: 'partial-result',
            kind: 'incomplete-data',
            message
        };
    }
}

function getApiError(response) {
    if (response.status === 401) {
        return new JiraApiError('Jira could not authenticate your session. Refresh Jira and try again.', {
            status: response.status,
            kind: 'authentication'
        });
    }

    if (response.status === 403) {
        return new JiraApiError('Jira denied access to some data. Check your Jira Software access and board or issue permissions.', {
            status: response.status,
            kind: 'permission'
        });
    }

    if (response.status === 404) {
        return new JiraApiError('Jira could not find this board or sprint, or your account cannot view it.', {
            status: response.status,
            kind: 'not-found'
        });
    }

    if (response.status === 429) {
        return new JiraApiError('Jira is temporarily rate limiting requests. Wait a moment and retry.', {
            status: response.status,
            kind: 'rate-limit'
        });
    }

    return new JiraApiError(`Jira returned an error (${response.status}). Try again later.`, {
        status: response.status,
        kind: 'api'
    });
}

function withTimeout(operation, timeoutMs) {
    let timeoutId;
    const timeout = new Promise((resolve, reject) => {
        timeoutId = setTimeout(() => {
            reject(new JiraApiError(
                `Jira did not respond within ${Math.round(timeoutMs / 1000)} seconds. Check your connection and try again.`,
                { kind: 'timeout' }
            ));
        }, timeoutMs);
    });

    return Promise.race([Promise.resolve().then(operation), timeout]).finally(() => {
        clearTimeout(timeoutId);
    });
}

async function requestJson(path, options = {}) {
    return withTimeout(async () => {
        let response;

        try {
            response = await requestJira(path, {
                ...options,
                headers: {
                    Accept: 'application/json',
                    ...options.headers
                }
            });
        } catch (error) {
            const detail = typeof error?.message === 'string' && error.message.trim()
                ? error.message.trim()
                : 'Unknown bridge error';
            throw new JiraApiError(`The Jira connection failed: ${detail}`, {
                kind: 'network',
                cause: error
            });
        }

        if (!response.ok) {
            throw getApiError(response);
        }

        try {
            return await response.json();
        } catch (error) {
            const detail = typeof error?.message === 'string' && error.message.trim()
                ? ` ${error.message.trim()}`
                : '';
            throw new JiraApiError(`Jira returned a response the dashboard could not read.${detail}`, {
                status: response.status,
                kind: 'invalid-response',
                cause: error
            });
        }
    }, REQUEST_TIMEOUT_MS);
}

function buildUrl(path, params) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
            query.set(key, String(value));
        }
    });
    return `${path}?${query.toString()}`;
}

export async function fetchProjects() {
    const projects = [];
    let startAt = 0;

    for (let pageNumber = 0; pageNumber < MAX_PAGE_REQUESTS; pageNumber += 1) {
        const page = await requestJson(buildUrl('/rest/api/3/project/search', {
            startAt,
            maxResults: PROJECT_PAGE_SIZE,
            orderBy: 'name'
        }));

        if (!Array.isArray(page.values)) {
            throw new JiraApiError('Jira returned an invalid project page.', { kind: 'invalid-response' });
        }

        projects.push(...page.values);

        if (page.isLast === true || page.values.length === 0) {
            return projects;
        }

        const nextStartAt = Number(page.startAt ?? startAt) + page.values.length;
        if (Number.isFinite(page.total) && nextStartAt >= Number(page.total)) {
            return projects;
        }

        if (nextStartAt <= startAt) {
            throw new JiraPartialResultError('Jira project pagination stopped before the final page.', projects);
        }
        startAt = nextStartAt;
    }

    throw new JiraPartialResultError('The project list exceeded the safe pagination limit.', projects);
}

async function fetchOffsetPages(path, params, collectionName, pageSize, label) {
    const items = [];
    let startAt = 0;

    for (let pageNumber = 0; pageNumber < MAX_PAGE_REQUESTS; pageNumber += 1) {
        let page;
        try {
            page = await requestJson(buildUrl(path, { ...params, startAt, maxResults: pageSize }));
        } catch (error) {
            if (items.length) {
                throw new JiraPartialResultError(`Jira returned only part of the ${label}.`, items, error);
            }
            throw error;
        }

        if (!Array.isArray(page[collectionName])) {
            const error = new JiraApiError(`Jira returned an invalid ${label} page.`, { kind: 'invalid-response' });
            if (items.length) {
                throw new JiraPartialResultError(`Jira returned only part of the ${label}.`, items, error);
            }
            throw error;
        }

        items.push(...page[collectionName]);
        if (page.isLast === true || page[collectionName].length === 0) {
            return items;
        }

        const nextStartAt = Number(page.startAt ?? startAt) + page[collectionName].length;
        if (Number.isFinite(page.total) && nextStartAt >= Number(page.total)) {
            return items;
        }

        if (nextStartAt <= startAt) {
            throw new JiraPartialResultError(`Jira ${label} pagination stopped before the final page.`, items);
        }
        startAt = nextStartAt;
    }

    throw new JiraPartialResultError(`The ${label} exceeded the safe pagination limit.`, items);
}

export async function fetchScrumBoards(projectKeyOrId) {
    const boards = await fetchOffsetPages(
        '/rest/agile/1.0/board',
        {
            type: 'scrum',
            projectTypeLocation: 'software',
            projectKeyOrId,
            orderBy: 'name'
        },
        'values',
        BOARD_PAGE_SIZE,
        'Scrum board list'
    );

    return boards.filter((board) => board?.type === 'scrum');
}

export async function fetchBoardSprints(boardId) {
    return fetchOffsetPages(
        `/rest/agile/1.0/board/${encodeURIComponent(boardId)}/sprint`,
        { state: 'active,future,closed' },
        'values',
        SPRINT_PAGE_SIZE,
        'sprint list'
    );
}

export async function fetchSprintDetails(sprintId) {
    return requestJson(`/rest/agile/1.0/sprint/${encodeURIComponent(sprintId)}`);
}

const SPRINT_ISSUE_FIELDS = ['project', 'summary', 'status', 'priority', 'issuetype', 'created'];

export async function fetchSprintIssuePage({ sprintId, maxResults = ISSUE_PAGE_SIZE, nextPageToken }) {
    const page = await requestJson(buildUrl(
        `/rest/software/1.0/sprint/${encodeURIComponent(sprintId)}/issue`,
        {
            maxResults,
            fields: SPRINT_ISSUE_FIELDS.join(','),
            nextPageToken
        }
    ));

    if (!Array.isArray(page.issues)) {
        throw new JiraApiError('Jira returned an invalid sprint issue page.', { kind: 'invalid-response' });
    }

    return page;
}

export async function fetchAllSprintIssues(sprintId) {
    const issues = [];
    const seenIssueIds = new Set();
    const seenIssueKeys = new Set();
    const seenTokens = new Set();
    let complete = true;
    let nextPageToken;

    const appendUniqueIssues = (pageIssues) => {
        pageIssues.forEach((issue) => {
            const issueId = issue?.id == null ? null : String(issue.id);
            const issueKey = typeof issue?.key === 'string' && issue.key ? issue.key : null;
            if (!issueId && !issueKey) {
                complete = false;
                issues.push(issue);
                return;
            }
            if ((issueId && seenIssueIds.has(issueId)) || (issueKey && seenIssueKeys.has(issueKey))) {
                // Do not let a repeated page row inflate visible sprint counts.
                complete = false;
                return;
            }
            if (issueId) seenIssueIds.add(issueId);
            if (issueKey) seenIssueKeys.add(issueKey);
            issues.push(issue);
        });
    };

    for (let pageNumber = 0; pageNumber < MAX_PAGE_REQUESTS; pageNumber += 1) {
        let page;
        try {
            page = await fetchSprintIssuePage({ sprintId, nextPageToken });
        } catch (error) {
            if (issues.length) {
                throw new JiraPartialResultError('Jira returned only part of the sprint issues.', issues, error);
            }
            throw error;
        }

        appendUniqueIssues(page.issues);
        if (page.isLast === true || !page.nextPageToken) {
            return { issues, complete };
        }

        if (seenTokens.has(page.nextPageToken)) {
            return { issues, complete: false };
        }

        seenTokens.add(page.nextPageToken);
        nextPageToken = page.nextPageToken;
    }

    return { issues, complete: false };
}

const CHANGELOG_PAGE_SIZE = 1000;
const CHANGELOG_ISSUE_BATCH_SIZE = 1000;

export async function fetchAllSprintChangelogs(issues) {
    const issueIds = issues.map((issue) => issue?.id).filter((id) => id != null).map(String);
    const historiesByIssueId = {};
    let error = null;

    if (issueIds.length !== issues.length) {
        return {
            historiesByIssueId,
            complete: false,
            error: new JiraApiError('Jira returned a sprint issue without an ID, so its changelog could not be requested.', {
                kind: 'invalid-response'
            })
        };
    }

    for (let batchStart = 0; batchStart < issueIds.length; batchStart += CHANGELOG_ISSUE_BATCH_SIZE) {
        const issueIdsOrKeys = issueIds.slice(batchStart, batchStart + CHANGELOG_ISSUE_BATCH_SIZE);
        const seenTokens = new Set();
        let nextPageToken;

        for (let pageNumber = 0; pageNumber < MAX_PAGE_REQUESTS; pageNumber += 1) {
            let page;
            try {
                page = await requestJson('/rest/api/3/changelog/bulkfetch', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        issueIdsOrKeys,
                        maxResults: CHANGELOG_PAGE_SIZE,
                        nextPageToken
                    })
                });
            } catch (requestError) {
                error = requestError;
                break;
            }

            if (!Array.isArray(page.issueChangeLogs)) {
                error = new JiraApiError('Jira returned an invalid sprint changelog page.', { kind: 'invalid-response' });
                break;
            }

            for (const issueLog of page.issueChangeLogs) {
                if (issueLog?.issueId == null || !Array.isArray(issueLog.changeHistories)) {
                    error = new JiraApiError('Jira returned an incomplete issue changelog record.', { kind: 'invalid-response' });
                    break;
                }

                const issueId = String(issueLog.issueId);
                historiesByIssueId[issueId] = [
                    ...(historiesByIssueId[issueId] || []),
                    ...issueLog.changeHistories
                ];
            }

            if (error) break;
            if (!page.nextPageToken) break;
            if (seenTokens.has(page.nextPageToken)) {
                error = new JiraApiError('Jira changelog pagination repeated a page token.', { kind: 'invalid-response' });
                break;
            }

            seenTokens.add(page.nextPageToken);
            nextPageToken = page.nextPageToken;
            if (pageNumber === MAX_PAGE_REQUESTS - 1) {
                error = new JiraPartialResultError('The changelog history exceeded the safe pagination limit.', historiesByIssueId);
            }
        }

        if (error) break;
    }

    return { historiesByIssueId, complete: !error, error };
}

export async function fetchJiraStatuses() {
    const statuses = await requestJson('/rest/api/3/status');
    if (!Array.isArray(statuses)) {
        throw new JiraApiError('Jira returned an invalid status list.', { kind: 'invalid-response' });
    }
    return statuses;
}

export async function fetchIssuePage({ jql, fields, maxResults = ISSUE_PAGE_SIZE, nextPageToken }) {
    const page = await requestJson(buildUrl('/rest/api/3/search/jql', {
        jql,
        maxResults,
        fields: fields.join(','),
        nextPageToken
    }));

    if (!Array.isArray(page.issues)) {
        throw new JiraApiError('Jira returned an invalid issue page.', { kind: 'invalid-response' });
    }

    return page;
}

export async function fetchAllIssues({ jql, fields, maxResults = ISSUE_PAGE_SIZE }) {
    const issues = [];
    const seenTokens = new Set();
    let nextPageToken;

    for (let pageNumber = 0; pageNumber < MAX_PAGE_REQUESTS; pageNumber += 1) {
        let page;
        try {
            page = await fetchIssuePage({ jql, fields, maxResults, nextPageToken });
        } catch (error) {
            if (issues.length) {
                throw new JiraPartialResultError(
                    'Jira returned only part of the matching issue set.',
                    issues,
                    error,
                    {
                        code: 'pagination-page-request-failed',
                        kind: error?.kind || 'api',
                        status: error?.status ?? null,
                        message: 'Jira failed while loading a later issue page.'
                    }
                );
            }
            throw error;
        }

        issues.push(...page.issues);
        if (page.isLast === true) {
            return { issues, complete: true, reason: null };
        }

        const followingToken = page.nextPageToken;
        if (!followingToken) {
            return {
                issues,
                complete: false,
                reason: {
                    code: 'pagination-missing-token',
                    kind: 'pagination',
                    message: 'Jira did not confirm the final issue page or provide a continuation token.'
                }
            };
        }
        if (seenTokens.has(followingToken)) {
            return {
                issues,
                complete: false,
                reason: {
                    code: 'pagination-repeated-token',
                    kind: 'pagination',
                    message: 'Jira repeated an issue page token before confirming the final page.'
                }
            };
        }

        seenTokens.add(followingToken);
        nextPageToken = followingToken;
    }

    return {
        issues,
        complete: false,
        reason: {
            code: 'pagination-page-limit',
            kind: 'pagination',
            message: `Jira issue pagination exceeded the safe limit of ${MAX_PAGE_REQUESTS} pages.`
        }
    };
}
