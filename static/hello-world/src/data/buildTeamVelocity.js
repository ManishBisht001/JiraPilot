const AVERAGE_SPRINT_COUNT = 6;

function parseSprintDates(sprint, now) {
    const start = Date.parse(sprint.startDate);
    const end = Date.parse(sprint.endDate);
    const completed = Date.parse(sprint.completeDate);
    const valid = Number.isFinite(start)
        && Number.isFinite(end)
        && Number.isFinite(completed)
        && start <= end
        && start <= completed
        && start <= now.getTime()
        && completed <= now.getTime();

    return {
        valid,
        start,
        end,
        completed,
        reason: valid ? '' : 'Sprint dates are missing, inconsistent, or still in the future.'
    };
}

function getIssueIdentity(issue) {
    return issue?.id != null ? String(issue.id) : issue?.key || null;
}

function summarizeSprint(sprint, result, index, now) {
    const issues = Array.isArray(result?.issues) ? result.issues : [];
    const byId = new Map();
    let issueDataValid = true;
    let duplicateIssue = false;
    let completedCount = 0;

    issues.forEach((issue) => {
        const identity = getIssueIdentity(issue);
        const category = issue?.fields?.status?.statusCategory?.key;
        if (!identity || !['new', 'indeterminate', 'done', 'completed'].includes(category)) {
            issueDataValid = false;
            return;
        }
        if (byId.has(identity)) {
            duplicateIssue = true;
            issueDataValid = false;
            return;
        }
        byId.set(identity, issue);
        if (category === 'done' || category === 'completed') completedCount += 1;
    });

    const pagesComplete = result?.complete === true;
    const countComplete = pagesComplete && issueDataValid && !duplicateIssue;
    const countPartial = !countComplete && issueDataValid && byId.size > 0;
    const dates = parseSprintDates(sprint, now);
    const reason = !pagesComplete
        ? result?.error?.message || 'Issue pagination did not finish for this sprint.'
        : !issueDataValid
            ? 'One or more visible issues did not include a valid status or identity.'
            : duplicateIssue
                ? 'Jira returned a duplicate issue across sprint pages.'
                : '';

    return {
        sprintId: String(sprint.id),
        name: sprint.name || `Sprint ${sprint.id}`,
        startDate: sprint.startDate || null,
        endDate: sprint.endDate || null,
        completeDate: sprint.completeDate || null,
        completeTimestamp: dates.valid ? dates.completed : null,
        originalIndex: index,
        visibleIssueCount: countComplete ? byId.size : null,
        completedCount: issueDataValid ? completedCount : null,
        countComplete,
        countPartial,
        dateComplete: dates.valid,
        dateReason: dates.reason,
        issueReason: reason
    };
}

export function buildTeamVelocity({ sprints = [], issueResults = new Map(), sprintListComplete = true, now = new Date() }) {
    const closedSprints = sprints.filter((sprint) => String(sprint.state || '').toLowerCase() === 'closed');
    const rows = closedSprints
        .map((sprint, index) => summarizeSprint(sprint, issueResults.get(String(sprint.id)), index, now))
        .sort((left, right) => {
            if (left.completeTimestamp == null && right.completeTimestamp == null) return left.originalIndex - right.originalIndex;
            if (left.completeTimestamp == null) return 1;
            if (right.completeTimestamp == null) return -1;
            return right.completeTimestamp - left.completeTimestamp;
        });

    const averageSprints = sprintListComplete
        ? rows.filter((row) => row.countComplete && row.dateComplete).slice(0, AVERAGE_SPRINT_COUNT)
        : [];
    const average = averageSprints.length
        ? averageSprints.reduce((sum, row) => sum + row.completedCount, 0) / averageSprints.length
        : null;
    const fullyVerifiedCount = rows.filter((row) => row.countComplete && row.dateComplete).length;

    let status = 'ready';
    if (!sprintListComplete) status = 'partial';
    else if (!closedSprints.length) status = 'empty';
    else if (rows.some((row) => !row.countComplete || !row.dateComplete)) status = 'partial';

    return {
        status,
        rows,
        average,
        averageSampleCount: averageSprints.length,
        averageRequestedCount: AVERAGE_SPRINT_COUNT,
        fullyVerifiedCount,
        sprintListComplete,
        message: !sprintListComplete
            ? 'The complete closed sprint list could not be verified, so a six-sprint average is unavailable.'
            : averageSprints.length < AVERAGE_SPRINT_COUNT
                ? `Only ${averageSprints.length} of the requested six fully verifiable closed sprints are available.`
                : ''
    };
}
