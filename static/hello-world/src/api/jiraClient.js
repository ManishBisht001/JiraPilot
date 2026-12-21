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
    constructor(message, items, cause) {
        super(message);
        this.name = 'JiraPartialResultError';
        this.items = items;
        this.cause = cause;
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

async function requestJson(path) {
    return withTimeout(async () => {
        let response;

        try {
            response = await requestJira(path, {
                headers: { Accept: 'application/json' }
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

const SPRINT_ISSUE_FIELDS = ['project', 'summary', 'status', 'priority', 'issuetype'];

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
    const seenTokens = new Set();
    let nextPageToken;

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

        issues.push(...page.issues);
        if (page.isLast === true || !page.nextPageToken) {
            return { issues, complete: true };
        }

        if (seenTokens.has(page.nextPageToken)) {
            return { issues, complete: false };
        }

        seenTokens.add(page.nextPageToken);
        nextPageToken = page.nextPageToken;
    }

    return { issues, complete: false };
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
                throw new JiraPartialResultError('Jira returned only part of the matching issue set.', issues, error);
            }
            throw error;
        }

        issues.push(...page.issues);
        if (page.isLast === true) {
            return { issues, complete: true };
        }

        const followingToken = page.nextPageToken;
        if (!followingToken || seenTokens.has(followingToken)) {
            return { issues, complete: false };
        }

        seenTokens.add(followingToken);
        nextPageToken = followingToken;
    }

    return { issues, complete: false };
}
