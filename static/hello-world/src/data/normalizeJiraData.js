const KNOWN_PRIORITIES = new Set(['highest', 'high', 'medium', 'low', 'lowest']);

function getIssueFields(issue) {
    return issue?.fields || {};
}

function getProjectKey(issue) {
    return getIssueFields(issue).project?.key || '';
}

function uniqueIssues(issues = []) {
    const byKey = new Map();
    issues.forEach((issue) => {
        if (issue?.key) {
            byKey.set(issue.key, issue);
        }
    });
    return [...byKey.values()];
}

function countIssuesByProject(issues = []) {
    return issues.reduce((counts, issue) => {
        const projectKey = getProjectKey(issue);
        if (projectKey) {
            counts.set(projectKey, (counts.get(projectKey) || 0) + 1);
        }
        return counts;
    }, new Map());
}

function makeMetric(value, complete, note = '') {
    return { value, complete, note };
}

function metricForProject(counts, projectKey, complete) {
    return makeMetric(counts.get(projectKey) || 0, complete);
}

function metricSum(issues, complete) {
    return makeMetric(uniqueIssues(issues).length, complete);
}

function getHealth(metrics) {
    const healthInputs = [metrics.overdue, metrics.dueSoon, metrics.blocked, metrics.stale];
    const complete = healthInputs.every((metric) => metric.complete);

    if (!complete) {
        return { label: 'Incomplete data', tone: 'attention', complete: false };
    }
    if (metrics.overdue.value > 0) {
        return { label: 'At risk', tone: 'risk', complete: true };
    }
    if (metrics.dueSoon.value > 0 || metrics.blocked.value > 0 || metrics.stale.value > 0) {
        return { label: 'Needs attention', tone: 'attention', complete: true };
    }
    return { label: 'No current alerts', tone: 'healthy', complete: true };
}

export function normalizeProject(project) {
    return {
        id: String(project.id),
        key: project.key,
        name: project.name,
        group: project.projectCategory?.name || project.projectTypeKey || 'Jira project'
    };
}

function formatDueDate(value) {
    if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return 'No due date';
    }

    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
}

function getStatusTone(status) {
    const statusName = String(status?.name || '').toLowerCase();
    const category = status?.statusCategory?.key;

    // Status text controls only the visual badge. Blocker metrics use issue links.
    if (statusName.includes('block')) return 'blocked';
    if (statusName.includes('review')) return 'review';
    if (category === 'done') return 'done';
    if (category === 'indeterminate') return 'progress';
    return 'todo';
}

function getPriorityKey(priority) {
    const value = String(priority || '').toLowerCase();
    return KNOWN_PRIORITIES.has(value) ? value : 'medium';
}

export function normalizeIssue(issue, overdueKeys = new Set()) {
    const fields = getIssueFields(issue);
    const dueDate = fields.duedate || null;
    return {
        id: String(issue.id || issue.key),
        key: issue.key,
        projectKey: fields.project?.key || '',
        summary: fields.summary || 'No summary provided',
        status: fields.status?.name || 'Unknown status',
        statusTone: getStatusTone(fields.status),
        priority: fields.priority?.name || 'Unassigned',
        priorityKey: getPriorityKey(fields.priority?.name),
        dueDate,
        dueDateLabel: formatDueDate(dueDate),
        isOverdue: overdueKeys.has(issue.key)
    };
}

export function collectBlockingReferences(issues = []) {
    const references = [];
    let complete = true;

    uniqueIssues(issues).forEach((issue) => {
        const fields = getIssueFields(issue);
        if (!Array.isArray(fields.issuelinks)) {
            complete = false;
            return;
        }

        fields.issuelinks.forEach((link) => {
            const inwardDescription = String(link.type?.inward || '').toLowerCase();
            const outwardDescription = String(link.type?.outward || '').toLowerCase();
            let blockerKey = null;

            if (/\bblocked by\b/.test(inwardDescription)) {
                blockerKey = link.inwardIssue?.key || null;
            } else if (/\bblocked by\b/.test(outwardDescription)) {
                blockerKey = link.outwardIssue?.key || null;
            } else {
                return;
            }

            if (!blockerKey) {
                complete = false;
                return;
            }

            references.push({ issueKey: issue.key, projectKey: getProjectKey(issue), blockerKey });
        });
    });

    return { references, complete };
}

export function buildDashboardModel({
    rawProjects,
    openResult,
    overdueResult,
    dueSoonResult,
    staleResult,
    recentPage,
    blockerResolutionByKey = new Map(),
    blockerLookupComplete = true,
    selectedProjectId = 'all'
}) {
    const projects = rawProjects.map(normalizeProject);
    const openIssues = uniqueIssues(openResult.issues);
    const overdueIssues = uniqueIssues(overdueResult.issues);
    const dueSoonIssues = uniqueIssues(dueSoonResult.issues);
    const staleIssues = uniqueIssues(staleResult.issues);
    const overdueKeys = new Set(overdueIssues.map((issue) => issue.key));

    const blockingReferences = collectBlockingReferences(openIssues);
    const blockedIssueKeys = new Set();
    let blockedComplete = openResult.complete && blockingReferences.complete && blockerLookupComplete;

    blockingReferences.references.forEach((reference) => {
        if (!blockerResolutionByKey.has(reference.blockerKey)) {
            blockedComplete = false;
            return;
        }

        if (blockerResolutionByKey.get(reference.blockerKey) === true) {
            blockedIssueKeys.add(reference.issueKey);
        }
    });

    const openByProject = countIssuesByProject(openIssues);
    const overdueByProject = countIssuesByProject(overdueIssues);
    const dueSoonByProject = countIssuesByProject(dueSoonIssues);
    const staleByProject = countIssuesByProject(staleIssues);
    const blockedByProject = new Map();
    blockedIssueKeys.forEach((issueKey) => {
        const issue = openIssues.find((item) => item.key === issueKey);
        const projectKey = getProjectKey(issue);
        if (projectKey) {
            blockedByProject.set(projectKey, (blockedByProject.get(projectKey) || 0) + 1);
        }
    });

    const healthProjects = projects
        .filter((project) => selectedProjectId === 'all' || project.id === selectedProjectId)
        .map((project) => {
            const metrics = {
                open: metricForProject(openByProject, project.key, openResult.complete),
                overdue: metricForProject(overdueByProject, project.key, overdueResult.complete),
                dueSoon: metricForProject(dueSoonByProject, project.key, dueSoonResult.complete),
                blocked: metricForProject(blockedByProject, project.key, blockedComplete),
                stale: metricForProject(staleByProject, project.key, staleResult.complete)
            };
            return { ...project, metrics, health: getHealth(metrics) };
        });

    const recentIssues = recentPage
        ? uniqueIssues(recentPage.issues).map((issue) => normalizeIssue(issue, overdueKeys))
        : [];

    return {
        projects,
        healthProjects,
        issues: recentIssues,
        recentNextPageToken: recentPage && recentPage.isLast !== true ? recentPage.nextPageToken || null : null,
        overdueKeys,
        metrics: {
            open: metricSum(openIssues, openResult.complete),
            overdue: metricSum(overdueIssues, overdueResult.complete),
            dueSoon: metricSum(dueSoonIssues, dueSoonResult.complete),
            blocked: makeMetric(blockedIssueKeys.size, blockedComplete, blockedComplete ? '' : 'Some blocking links could not be verified.'),
            stale: metricSum(staleIssues, staleResult.complete)
        }
    };
}

export function mergeRecentIssues(existingIssues, nextIssues, overdueKeys) {
    return uniqueIssues([...existingIssues, ...nextIssues]).map((issue) => normalizeIssue(issue, overdueKeys));
}
