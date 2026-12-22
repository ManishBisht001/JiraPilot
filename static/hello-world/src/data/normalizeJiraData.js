const KNOWN_PRIORITIES = new Set(['highest', 'high', 'medium', 'low', 'lowest']);

function getIssueFields(issue) {
    return issue?.fields || {};
}

function getProjectKey(issue) {
    return getIssueFields(issue).project?.key || '';
}

function hasProjectForEveryIssue(issues) {
    return issues.every((issue) => Boolean(getProjectKey(issue)));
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
    const count = counts.get(projectKey) || 0;
    return makeMetric(!complete && count === 0 ? null : count, complete);
}

function metricSum(issues, complete) {
    const count = uniqueIssues(issues).length;
    return makeMetric(!complete && count === 0 ? null : count, complete);
}

function buildCompletionTrend(issues, complete, now = new Date()) {
    if (!complete) {
        return {
            status: 'partial',
            points: [],
            message: 'Jira did not return every issue in the current Done status category, so monthly resolution-date totals cannot be verified.'
        };
    }

    const unique = uniqueIssues(issues);
    const completionTimes = unique.map((issue) => Date.parse(getIssueFields(issue).resolutiondate));
    if (completionTimes.some((timestamp) => !Number.isFinite(timestamp) || timestamp > now.getTime())) {
        return {
            status: 'unavailable',
            points: [],
            message: 'At least one current Done issue has no valid resolution date, so its monthly resolution-date distribution is unavailable.'
        };
    }

    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth();
    const points = Array.from({ length: 6 }, (_, index) => {
        const monthStart = new Date(Date.UTC(currentYear, currentMonth - (5 - index), 1));
        const year = monthStart.getUTCFullYear();
        const month = monthStart.getUTCMonth();
        const key = `${year}-${String(month + 1).padStart(2, '0')}`;
        const count = completionTimes.filter((timestamp) => {
            const date = new Date(timestamp);
            return date.getUTCFullYear() === year && date.getUTCMonth() === month;
        }).length;

        return {
            key,
            label: new Intl.DateTimeFormat(undefined, { month: 'short', year: '2-digit', timeZone: 'UTC' }).format(monthStart),
            count
        };
    });

    return { status: 'ready', points, message: '' };
}

function getHealth(metrics) {
    const requiredMetrics = [
        ['unresolved issues', metrics.open],
        ['overdue issues', metrics.overdue],
        ['due-soon issues', metrics.dueSoon],
        ['stale issues', metrics.stale],
        ['unresolved blockers', metrics.unresolvedBlockers]
    ];
    const incomplete = requiredMetrics
        .filter(([, metric]) => !metric?.complete || metric.value == null)
        .map(([label]) => label);

    if (incomplete.length) {
        return {
            label: 'Data incomplete',
            tone: 'incomplete',
            complete: false,
            reason: `Could not verify: ${incomplete.join(', ')}.`
        };
    }

    const reasons = [];
    // These are categorical signal rules, not a weighted health score.
    if (metrics.overdue.value > 0) {
        reasons.push(`${metrics.overdue.value} overdue unresolved ${metrics.overdue.value === 1 ? 'issue' : 'issues'}`);
    }
    if (metrics.dueSoon.value > 0) {
        reasons.push(`${metrics.dueSoon.value} unresolved ${metrics.dueSoon.value === 1 ? 'issue is' : 'issues are'} due within seven days`);
    }
    if (metrics.stale.value > 0) {
        reasons.push(`${metrics.stale.value} stale unresolved ${metrics.stale.value === 1 ? 'issue' : 'issues'}`);
    }
    if (metrics.unresolvedBlockers.value > 0) {
        const blockedCount = metrics.blocked.value;
        reasons.push(`${metrics.unresolvedBlockers.value} unresolved ${metrics.unresolvedBlockers.value === 1 ? 'blocker affects' : 'blockers affect'} ${blockedCount} visible unresolved ${blockedCount === 1 ? 'issue' : 'issues'}`);
    }

    if (metrics.overdue.value > 0) {
        return { label: 'At risk', tone: 'risk', complete: true, reason: reasons.join('; ') };
    }
    if (reasons.length) {
        return { label: 'Needs attention', tone: 'attention', complete: true, reason: reasons.join('; ') };
    }
    return {
        label: 'No current alerts',
        tone: 'healthy',
        complete: true,
        reason: metrics.open.value > 0
            ? `No overdue, due-soon, stale, or unresolved blocker signals; ${metrics.open.value} unresolved ${metrics.open.value === 1 ? 'issue remains' : 'issues remain'}.`
            : 'All checked issue and blocker signals are zero.'
    };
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
    const referencesByPair = new Map();
    const reasons = [];
    const addReason = (code, message) => {
        if (!reasons.some((reason) => reason.code === code)) {
            reasons.push({ code, kind: 'blocker-validation', message });
        }
    };
    const unique = uniqueIssues(issues);
    if (unique.length !== issues.length) {
        addReason('duplicate-open-issues', 'Jira returned duplicate unresolved issue rows, so blocker verification is incomplete.');
    }

    unique.forEach((issue) => {
        const fields = getIssueFields(issue);
        const projectKey = getProjectKey(issue);
        if (!issue?.key) {
            addReason('open-issue-key-missing', 'Jira omitted an issue key from an unresolved issue row.');
            return;
        }
        if (!projectKey) {
            addReason('open-issue-project-missing', 'Jira omitted the project key for an unresolved issue.');
            return;
        }
        if (!Object.prototype.hasOwnProperty.call(fields, 'resolution')) {
            addReason('open-issue-resolution-missing', 'Jira omitted resolution data for an unresolved issue.');
            return;
        }
        if (fields.resolution != null) {
            addReason('open-issue-resolution-conflict', 'An issue returned by the unresolved query has a resolution, so its blocker state cannot be verified.');
            return;
        }
        if (!Array.isArray(fields.issuelinks)) {
            addReason('open-issue-links-missing', 'Jira omitted issue-link data for an unresolved issue.');
            return;
        }

        fields.issuelinks.forEach((link) => {
            if (!link?.type || (Boolean(link.inwardIssue) && Boolean(link.outwardIssue))) {
                addReason('issue-link-invalid', 'Jira returned an issue link with missing or conflicting relationship details.');
                return;
            }
            const inwardDescription = String(link.type?.inward || '').toLowerCase();
            const outwardDescription = String(link.type?.outward || '').toLowerCase();
            const linkName = String(link.type?.name || '').toLowerCase();
            const hasBlockingDescription = /\bblocks?\b|\bblocked by\b/.test(`${inwardDescription} ${outwardDescription} ${linkName}`);

            if (link.inwardIssue) {
                if (/\bblocked by\b/.test(inwardDescription)) {
                    if (!link.inwardIssue.key) {
                        addReason('linked-blocker-key-missing', 'Jira omitted the key for a linked blocking issue.');
                        return;
                    }
                    const pairKey = `${issue.key}:${link.inwardIssue.key}`;
                    referencesByPair.set(pairKey, {
                        issueKey: issue.key,
                        projectKey,
                        blockerKey: link.inwardIssue.key
                    });
                } else if (!/\bblocks?\b/.test(inwardDescription) && hasBlockingDescription) {
                    addReason('blocking-direction-unverified', 'Jira returned a blocking link whose direction could not be verified.');
                }
                return;
            }

            if (link.outwardIssue) {
                if (/\bblocked by\b/.test(outwardDescription)) {
                    if (!link.outwardIssue.key) {
                        addReason('linked-blocker-key-missing', 'Jira omitted the key for a linked blocking issue.');
                    } else {
                        const pairKey = `${issue.key}:${link.outwardIssue.key}`;
                        referencesByPair.set(pairKey, {
                            issueKey: issue.key,
                            projectKey,
                            blockerKey: link.outwardIssue.key
                        });
                    }
                } else if (!/\bblocks?\b/.test(outwardDescription) && hasBlockingDescription) {
                    addReason('blocking-direction-unverified', 'Jira returned a blocking link whose direction could not be verified.');
                }
                return;
            }

            if (hasBlockingDescription) {
                addReason('blocking-issue-missing', 'Jira returned a blocking relationship without a linked issue.');
            }
        });
    });

    return {
        references: [...referencesByPair.values()],
        complete: reasons.length === 0,
        reasons
    };
}

export function hasIncompleteDashboardData(model, diagnostics = []) {
    return diagnostics.length > 0 || Object.values(model.metrics).some((metric) => !metric.complete);
}

export function buildDashboardModel({
    rawProjects,
    totalResult,
    openResult,
    completedResult,
    overdueResult,
    dueSoonResult,
    staleResult,
    recentPage,
    blockerResolutionByKey = new Map(),
    blockerLookupComplete = true,
    selectedProjectId = 'all'
}) {
    const projects = rawProjects.map(normalizeProject);
    const totalIssues = uniqueIssues(totalResult.issues);
    const openIssues = uniqueIssues(openResult.issues);
    const completedIssues = uniqueIssues(completedResult.issues);
    const overdueIssues = uniqueIssues(overdueResult.issues);
    const dueSoonIssues = uniqueIssues(dueSoonResult.issues);
    const staleIssues = uniqueIssues(staleResult.issues);
    const overdueKeys = new Set(overdueIssues.map((issue) => issue.key));
    const openProjectsComplete = openResult.complete && hasProjectForEveryIssue(openIssues);
    const overdueProjectsComplete = overdueResult.complete && hasProjectForEveryIssue(overdueIssues);
    const dueSoonProjectsComplete = dueSoonResult.complete && hasProjectForEveryIssue(dueSoonIssues);
    const staleProjectsComplete = staleResult.complete && hasProjectForEveryIssue(staleIssues);

    const blockingReferences = collectBlockingReferences(openIssues);
    const blockedIssueKeys = new Set();
    const unresolvedBlockerKeys = new Set();
    const unresolvedBlockersByProject = new Map();
    let blockedComplete = openResult.complete && blockingReferences.complete && blockerLookupComplete;

    blockingReferences.references.forEach((reference) => {
        if (!blockerResolutionByKey.has(reference.blockerKey)) {
            blockedComplete = false;
            return;
        }

        if (blockerResolutionByKey.get(reference.blockerKey) === true) {
            blockedIssueKeys.add(reference.issueKey);
            unresolvedBlockerKeys.add(reference.blockerKey);
            const projectBlockers = unresolvedBlockersByProject.get(reference.projectKey) || new Set();
            projectBlockers.add(reference.blockerKey);
            unresolvedBlockersByProject.set(reference.projectKey, projectBlockers);
        }
    });

    const openByProject = countIssuesByProject(openIssues);
    const overdueByProject = countIssuesByProject(overdueIssues);
    const dueSoonByProject = countIssuesByProject(dueSoonIssues);
    const staleByProject = countIssuesByProject(staleIssues);
    const unresolvedBlockerCountByProject = new Map(
        [...unresolvedBlockersByProject.entries()].map(([projectKey, blockerKeys]) => [projectKey, blockerKeys.size])
    );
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
                open: metricForProject(openByProject, project.key, openProjectsComplete),
                overdue: metricForProject(overdueByProject, project.key, overdueProjectsComplete),
                dueSoon: metricForProject(dueSoonByProject, project.key, dueSoonProjectsComplete),
                blocked: metricForProject(blockedByProject, project.key, blockedComplete),
                unresolvedBlockers: metricForProject(unresolvedBlockerCountByProject, project.key, blockedComplete),
                stale: metricForProject(staleByProject, project.key, staleProjectsComplete)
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
        completionTrend: buildCompletionTrend(completedIssues, completedResult.complete),
        metrics: {
            total: metricSum(totalIssues, totalResult.complete),
            open: metricSum(openIssues, openResult.complete),
            completed: metricSum(completedIssues, completedResult.complete),
            overdue: metricSum(overdueIssues, overdueResult.complete),
            dueSoon: metricSum(dueSoonIssues, dueSoonResult.complete),
            blocked: makeMetric(!blockedComplete && blockedIssueKeys.size === 0 ? null : blockedIssueKeys.size, blockedComplete, blockedComplete ? '' : 'Some blocking links could not be verified.'),
            unresolvedBlockers: makeMetric(!blockedComplete && unresolvedBlockerKeys.size === 0 ? null : unresolvedBlockerKeys.size, blockedComplete, blockedComplete ? '' : 'Some linked blocker resolutions could not be verified.'),
            stale: metricSum(staleIssues, staleResult.complete)
        }
    };
}

export function mergeRecentIssues(existingIssues, nextIssues, overdueKeys) {
    return uniqueIssues([...existingIssues, ...nextIssues]).map((issue) => normalizeIssue(issue, overdueKeys));
}
