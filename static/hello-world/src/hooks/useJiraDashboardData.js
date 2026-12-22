import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchAllIssues, fetchIssuePage, fetchProjects, JiraApiError, JiraPartialResultError } from '../api/jiraClient';
import {
    buildDashboardModel,
    collectBlockingReferences,
    hasIncompleteDashboardData,
    mergeRecentIssues
} from '../data/normalizeJiraData';

const OPEN_ISSUE_FIELDS = ['project', 'summary', 'status', 'priority', 'duedate', 'resolution', 'updated', 'issuelinks'];
const METRIC_FIELDS = ['project'];
const COMPLETED_ISSUE_FIELDS = ['project', 'status', 'resolutiondate'];
const RECENT_ISSUE_FIELDS = ['project', 'summary', 'status', 'priority', 'duedate', 'resolution', 'updated'];
const BLOCKER_FIELDS = ['project', 'resolution'];
const ISSUE_PAGE_SIZE = 100;
const RECENT_PAGE_SIZE = 20;
const BLOCKER_KEY_BATCH_SIZE = 80;

function quoteJql(value) {
    return `"${String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

function projectClause(project) {
    return project ? `project = ${quoteJql(project.key)}` : '';
}

function createJql(project, predicate, orderBy) {
    const parts = [projectClause(project), predicate].filter(Boolean);
    const query = parts.join(' AND ');
    return orderBy ? `${query}${query ? ' ' : ''}ORDER BY ${orderBy}` : query;
}

function createRecentIssuesJql(project, availableProjects) {
    // Jira rejects an all-project query without a restriction. Scope the default
    // view to the projects already returned by Jira, while keeping selected-project
    // views and token-based pagination on the same JQL.
    const scope = project
        ? projectClause(project)
        : `project in (${availableProjects.map((item) => quoteJql(item.key)).join(', ')})`;
    return `${scope} ORDER BY updated DESC`;
}

function normalizeSearchResult(result) {
    if (result.status === 'fulfilled') {
        return result.value;
    }

    const error = result.reason;
    if (error instanceof JiraPartialResultError) {
        return {
            issues: error.items,
            complete: false,
            error: error.cause,
            reason: error.reason
        };
    }
    return { issues: [], complete: false, error, reason: null };
}

function getErrorMessage(error) {
    const source = error instanceof JiraPartialResultError ? error.cause || error : error;
    if (source?.status === 401) return 'Jira could not authenticate your session. Refresh Jira and try again.';
    if (source?.status === 403) return 'Jira denied access to some issue data. Check your project and issue permissions.';
    if (source?.status === 404) return 'Jira could not find the requested issue data, or your account cannot view it.';
    if (source?.status === 429) return 'Jira is temporarily rate limiting requests. Wait a moment and retry.';
    if (source?.kind === 'timeout') return 'Jira did not respond in time. Check your connection and retry.';
    if (source?.kind === 'network') return 'The Jira connection failed. Check your connection and retry.';
    if (source?.kind === 'invalid-response') return 'Jira returned a response the app could not read. Retry the request.';
    return 'Jira data could not be loaded. Try again.';
}

function addDiagnostic(diagnostics, diagnostic) {
    if (!diagnostic?.code || diagnostics.some((item) => item.message === diagnostic.message && item.status === diagnostic.status)) {
        return;
    }
    diagnostics.push(diagnostic);
}

function requestDiagnostic(error, code = 'jira-request-failed') {
    const source = error instanceof JiraPartialResultError ? error.cause || error : error;
    const status = source?.status ?? error?.status ?? null;
    const kind = source?.kind || error?.kind || 'api';
    let message;

    if (status === 401) {
        message = 'Jira could not authenticate a required data request (HTTP 401).';
    } else if (status === 403) {
        message = 'Jira denied access to a required data request (HTTP 403).';
    } else if (status === 404) {
        message = 'Jira could not find or allow access to required issue data (HTTP 404).';
    } else if (status === 429) {
        message = 'Jira rate limited a required data request (HTTP 429).';
    } else if (status != null) {
        message = `Jira could not complete a required data request (HTTP ${status}).`;
    } else if (kind === 'timeout') {
        message = 'A required Jira data request timed out.';
    } else if (kind === 'network') {
        message = 'A required Jira data request failed because the connection was interrupted.';
    } else if (kind === 'invalid-response') {
        message = 'Jira returned a response that did not contain the required data.';
    } else {
        message = 'Jira could not verify a required data request.';
    }

    return { code, kind, status, message };
}

function addResultDiagnostics(diagnostics, result, label) {
    if (result.reason) addDiagnostic(diagnostics, result.reason);
    if (result.error) addDiagnostic(diagnostics, requestDiagnostic(result.error, `${label}-request-failed`));
    if (!result.complete && !result.reason && !result.error) {
        addDiagnostic(diagnostics, {
            code: `${label}-incomplete`,
            kind: 'incomplete-data',
            status: null,
            message: `Jira did not return a complete ${label} result.`
        });
    }
}

function summarizeDiagnostics(diagnostics) {
    const unique = diagnostics.filter((diagnostic, index) => diagnostics.findIndex((candidate) => (
        candidate.message === diagnostic.message && candidate.status === diagnostic.status
    )) === index);
    const primary = unique.find((diagnostic) => diagnostic.kind === 'timeout') || unique[0];

    return {
        kind: primary?.kind || 'incomplete-data',
        status: primary?.status ?? null,
        diagnostics: unique,
        message: unique.map((diagnostic) => diagnostic.message).join(' ')
    };
}

function recordBlockerIssue(issue, resolutionByKey, diagnostics) {
    if (!issue?.key) {
        addDiagnostic(diagnostics, {
            code: 'linked-issue-key-missing',
            kind: 'blocker-validation',
            status: null,
            message: 'Jira returned linked issue data without an issue key.'
        });
        return;
    }
    if (!Object.prototype.hasOwnProperty.call(issue.fields || {}, 'resolution')) {
        addDiagnostic(diagnostics, {
            code: 'linked-issue-resolution-missing',
            kind: 'blocker-validation',
            status: null,
            message: 'Jira omitted resolution data for a linked issue.'
        });
        return;
    }
    resolutionByKey.set(issue.key, issue.fields.resolution == null);
}

export async function verifyBlockingIssues(openResult) {
    const references = collectBlockingReferences(openResult.issues);
    const blockerKeys = [...new Set(references.references.map((reference) => reference.blockerKey))];
    const resolutionByKey = new Map();
    const diagnostics = [...references.reasons];
    let complete = openResult.complete && references.complete;

    addResultDiagnostics(diagnostics, openResult, 'open-issue');

    if (!blockerKeys.length) {
        return { resolutionByKey, complete, diagnostics };
    }

    for (let start = 0; start < blockerKeys.length; start += BLOCKER_KEY_BATCH_SIZE) {
        const batch = blockerKeys.slice(start, start + BLOCKER_KEY_BATCH_SIZE);
        const validKeys = batch.filter((key) => /^[A-Za-z][A-Za-z0-9_]*-\d+$/.test(key));
        if (validKeys.length !== batch.length) {
            complete = false;
            addDiagnostic(diagnostics, {
                code: 'linked-issue-key-invalid',
                kind: 'blocker-validation',
                status: null,
                message: 'A linked issue key has an unsupported format, so its resolution could not be checked.'
            });
        }
        if (!validKeys.length) {
            continue;
        }

        const jql = `key in (${validKeys.map(quoteJql).join(', ')}) ORDER BY key ASC`;
        try {
            const result = await fetchAllIssues({ jql, fields: BLOCKER_FIELDS, maxResults: ISSUE_PAGE_SIZE });
            if (!result.complete) {
                complete = false;
            }
            addResultDiagnostics(diagnostics, result, 'linked-issue');

            result.issues.forEach((issue) => {
                recordBlockerIssue(issue, resolutionByKey, diagnostics);
            });

            if (validKeys.some((key) => !resolutionByKey.has(key))) {
                // The linked issue might be resolved, inaccessible, or removed. Its state is not verified.
                complete = false;
                addDiagnostic(diagnostics, {
                    code: 'linked-issue-not-returned',
                    kind: 'blocker-validation',
                    status: null,
                    message: 'Jira did not return one or more linked issues; they may be inaccessible or removed.'
                });
            }
        } catch (error) {
            complete = false;
            if (error instanceof JiraPartialResultError) {
                addDiagnostic(diagnostics, error.reason);
            }
            addDiagnostic(diagnostics, requestDiagnostic(error, 'linked-issue-request-failed'));
            if (error instanceof JiraPartialResultError) {
                error.items.forEach((issue) => {
                    recordBlockerIssue(issue, resolutionByKey, diagnostics);
                });
            }
        }
    }

    if (!complete && !diagnostics.length) {
        addDiagnostic(diagnostics, {
            code: 'blocker-verification-incomplete',
            kind: 'incomplete-data',
            status: null,
            message: 'Jira could not verify all linked blocker details.'
        });
    }

    return { resolutionByKey, complete, diagnostics };
}

function makeEmptyDashboard() {
    return {
        projects: [],
        healthProjects: [],
        issues: [],
        recentNextPageToken: null,
        overdueKeys: new Set(),
        completionTrend: {
            status: 'unavailable',
            points: [],
            message: 'Completion trend data has not loaded.'
        },
        metrics: {
            total: { value: null, complete: false },
            open: { value: null, complete: false },
            completed: { value: null, complete: false },
            overdue: { value: null, complete: false },
            dueSoon: { value: null, complete: false },
            blocked: { value: null, complete: false, note: '' },
            unresolvedBlockers: { value: null, complete: false, note: '' },
            stale: { value: null, complete: false }
        }
    };
}

export default function useJiraDashboardData(selectedProjectId) {
    const [projects, setProjects] = useState([]);
    const [projectStatus, setProjectStatus] = useState('loading');
    const [projectError, setProjectError] = useState(null);
    const [dashboard, setDashboard] = useState(makeEmptyDashboard);
    const [dashboardStatus, setDashboardStatus] = useState('idle');
    const [dashboardError, setDashboardError] = useState(null);
    const [loadMoreError, setLoadMoreError] = useState(null);
    const [isLoadingMore, setIsLoadingMore] = useState(false);
    const [lastRefreshed, setLastRefreshed] = useState(null);
    const [reloadToken, setReloadToken] = useState(0);

    useEffect(() => {
        let isCurrent = true;
        setProjectStatus('loading');
        setProjectError(null);

        fetchProjects().then((rawProjects) => {
            if (!isCurrent) return;
            setProjects(rawProjects);
            setProjectStatus(rawProjects.length ? 'ready' : 'empty');
        }).catch((error) => {
            if (!isCurrent) return;
            setProjects([]);
            setProjectError(error);
            setProjectStatus('error');
        });

        return () => {
            isCurrent = false;
        };
    }, [reloadToken]);

    const selectedProject = useMemo(
        () => selectedProjectId === 'all'
            ? null
            : projects.find((project) => String(project.id) === String(selectedProjectId)) || null,
        [projects, selectedProjectId]
    );

    useEffect(() => {
        if (projectStatus !== 'ready') {
            setDashboardStatus(projectStatus === 'empty' ? 'empty' : 'idle');
            return undefined;
        }

        if (selectedProjectId !== 'all' && !selectedProject) {
            setDashboardStatus('error');
            setDashboardError(new JiraApiError('The selected project is no longer available to your Jira account.', { kind: 'permission' }));
            return undefined;
        }

        let isCurrent = true;
        setDashboardStatus('loading');
        setDashboardError(null);
        setLoadMoreError(null);
        setDashboard(makeEmptyDashboard());

        const totalJql = createJql(selectedProject, selectedProject ? '' : 'project IS NOT EMPTY', 'key ASC');
        const openJql = createJql(selectedProject, 'resolution IS EMPTY', 'key ASC');
        const completedJql = createJql(selectedProject, 'statusCategory = Done', 'key ASC');
        const overdueJql = createJql(selectedProject, 'resolution IS EMPTY AND duedate < startOfDay()', 'key ASC');
        const dueSoonJql = createJql(selectedProject, 'resolution IS EMPTY AND duedate >= startOfDay() AND duedate <= endOfDay("+7d")', 'key ASC');
        const staleJql = createJql(selectedProject, 'resolution IS EMPTY AND updated < startOfDay("-14d")', 'key ASC');
        const recentJql = createRecentIssuesJql(selectedProject, projects);

        async function loadDashboard() {
            const [totalSettled, openSettled, completedSettled, overdueSettled, dueSoonSettled, staleSettled, recentSettled] = await Promise.allSettled([
                fetchAllIssues({ jql: totalJql, fields: METRIC_FIELDS, maxResults: ISSUE_PAGE_SIZE }),
                fetchAllIssues({ jql: openJql, fields: OPEN_ISSUE_FIELDS, maxResults: ISSUE_PAGE_SIZE }),
                fetchAllIssues({ jql: completedJql, fields: COMPLETED_ISSUE_FIELDS, maxResults: ISSUE_PAGE_SIZE }),
                fetchAllIssues({ jql: overdueJql, fields: METRIC_FIELDS, maxResults: ISSUE_PAGE_SIZE }),
                fetchAllIssues({ jql: dueSoonJql, fields: METRIC_FIELDS, maxResults: ISSUE_PAGE_SIZE }),
                fetchAllIssues({ jql: staleJql, fields: METRIC_FIELDS, maxResults: ISSUE_PAGE_SIZE }),
                fetchIssuePage({ jql: recentJql, fields: RECENT_ISSUE_FIELDS, maxResults: RECENT_PAGE_SIZE })
            ]);

            const totalResult = normalizeSearchResult(totalSettled);
            const openResult = normalizeSearchResult(openSettled);
            const completedResult = normalizeSearchResult(completedSettled);
            const overdueResult = normalizeSearchResult(overdueSettled);
            const dueSoonResult = normalizeSearchResult(dueSoonSettled);
            const staleResult = normalizeSearchResult(staleSettled);
            const recentPage = recentSettled.status === 'fulfilled' ? recentSettled.value : null;
            const recentError = recentSettled.status === 'rejected' ? recentSettled.reason : null;
            const blockerResult = await verifyBlockingIssues(openResult);

            if (!isCurrent) return;

            const model = buildDashboardModel({
                rawProjects: projects,
                totalResult,
                openResult,
                completedResult,
                overdueResult,
                dueSoonResult,
                staleResult,
                recentPage,
                blockerResolutionByKey: blockerResult.resolutionByKey,
                blockerLookupComplete: blockerResult.complete,
                selectedProjectId
            });

            const diagnostics = [];
            addResultDiagnostics(diagnostics, totalResult, 'total-issue');
            addResultDiagnostics(diagnostics, openResult, 'open-issue');
            addResultDiagnostics(diagnostics, completedResult, 'completed-issue');
            addResultDiagnostics(diagnostics, overdueResult, 'overdue-issue');
            addResultDiagnostics(diagnostics, dueSoonResult, 'due-soon-issue');
            addResultDiagnostics(diagnostics, staleResult, 'stale-issue');
            if (recentError) addDiagnostic(diagnostics, requestDiagnostic(recentError, 'recent-issue-request-failed'));
            blockerResult.diagnostics.forEach((diagnostic) => addDiagnostic(diagnostics, diagnostic));

            const isPartial = hasIncompleteDashboardData(model, diagnostics);
            if (isPartial && diagnostics.length === 0) {
                diagnostics.push({
                    code: 'dashboard-metric-incomplete',
                    kind: 'incomplete-data',
                    status: null,
                    message: 'One or more required dashboard metrics could not be verified.'
                });
            }
            const displayError = isPartial ? summarizeDiagnostics(diagnostics) : null;
            setDashboard(model);
            setDashboardError(displayError);
            setDashboardStatus(isPartial ? 'partial' : 'ready');
            setLastRefreshed(new Date());
        }

        loadDashboard().catch((error) => {
            if (!isCurrent) return;
            setDashboardError(error);
            setDashboardStatus('error');
        });

        return () => {
            isCurrent = false;
        };
    }, [projectStatus, projects, reloadToken, selectedProject, selectedProjectId]);

    const refresh = useCallback(() => {
        setProjectStatus('loading');
        setProjectError(null);
        setDashboardStatus('idle');
        setDashboardError(null);
        setLoadMoreError(null);
        setReloadToken((token) => token + 1);
    }, []);

    const loadMoreIssues = useCallback(async () => {
        if (!dashboard.recentNextPageToken || isLoadingMore) return;

        setIsLoadingMore(true);
        setLoadMoreError(null);
        const recentJql = createRecentIssuesJql(selectedProject, projects);

        try {
            const page = await fetchIssuePage({
                jql: recentJql,
                fields: RECENT_ISSUE_FIELDS,
                maxResults: RECENT_PAGE_SIZE,
                nextPageToken: dashboard.recentNextPageToken
            });

            if (page.isLast !== true && !page.nextPageToken) {
                throw new JiraApiError('Jira could not provide the next issue page.', { kind: 'invalid-response' });
            }

            setDashboard((current) => ({
                ...current,
                issues: mergeRecentIssues(current.issues, page.issues, current.overdueKeys),
                recentNextPageToken: page.isLast !== true ? page.nextPageToken || null : null
            }));
        } catch (error) {
            setLoadMoreError(getErrorMessage(error));
        } finally {
            setIsLoadingMore(false);
        }
    }, [dashboard.overdueKeys, dashboard.recentNextPageToken, isLoadingMore, projects, selectedProject]);

    return {
        projects,
        projectStatus,
        projectError,
        dashboard,
        dashboardStatus,
        dashboardError,
        loadMoreError,
        isLoadingMore,
        lastRefreshed,
        refresh,
        loadMoreIssues
    };
}
