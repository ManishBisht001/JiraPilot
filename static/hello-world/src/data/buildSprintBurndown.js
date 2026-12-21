function getTimestamp(value) {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value < 1_000_000_000_000 ? value * 1000 : value;
    }

    if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
        const numericValue = Number(value);
        return numericValue < 1_000_000_000_000 ? numericValue * 1000 : numericValue;
    }

    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? timestamp : null;
}

function getId(value) {
    return value == null || String(value).trim() === '' ? null : String(value).trim();
}

function parseSprintIds(value) {
    if (value == null) return [];
    if (Array.isArray(value)) {
        const parsedValues = value.map((item) => parseSprintIds(item));
        return parsedValues.some((ids) => ids == null) ? null : parsedValues.flat();
    }
    if (typeof value === 'object' && value.id != null) return [String(value.id)];

    const text = String(value).trim();
    if (!text) return [];
    if (/^\d+$/.test(text)) return [text];

    const legacyIds = [...text.matchAll(/\bid=(\d+)\b/g)].map((match) => match[1]);
    if (legacyIds.length) return legacyIds;

    if (/^[\s\[\]{}"',\d]+$/.test(text)) {
        return text.match(/\d+/g) || [];
    }

    return null;
}

function setsMatch(left, right) {
    const leftSet = new Set(left);
    const rightSet = new Set(right);
    return leftSet.size === rightSet.size && [...leftSet].every((value) => rightSet.has(value));
}

function getHistoryItems(history) {
    return Array.isArray(history?.items) ? history.items : [];
}

function getChangeKind(item) {
    const field = String(item?.field || '').trim().toLowerCase();
    const fieldId = String(item?.fieldId || '').trim().toLowerCase();
    if (field === 'status' || fieldId === 'status') return 'status';
    if (field === 'sprint' || fieldId === 'sprint') return 'sprint';
    return null;
}

function isDoneStatus(statusId, statusById) {
    const category = statusById.get(String(statusId))?.statusCategory?.key?.toLowerCase();
    return category === 'done' || category === 'completed';
}

function hasStatusCategory(statusId, statusById) {
    const key = statusById.get(String(statusId))?.statusCategory?.key;
    return typeof key === 'string' && key.trim().length > 0;
}

function unavailable(message) {
    return { status: 'unavailable', message };
}

export function buildSprintBurndown({ sprint, issues, historiesByIssueId, statuses, now = Date.now() }) {
    if (!Array.isArray(issues) || issues.length === 0) {
        return { status: 'empty', points: [], issueCount: 0 };
    }

    const sprintStart = getTimestamp(sprint?.startDate);
    const sprintEnd = getTimestamp(sprint?.endDate);
    if (!getId(sprint?.id) || sprintStart == null || sprintEnd == null || sprintEnd <= sprintStart) {
        return unavailable('Jira did not provide a valid sprint start and end date, so a dated burndown cannot be verified.');
    }
    if (now < sprintStart) {
        return { status: 'not-started', points: [], issueCount: issues.length, sprintStart, sprintEnd };
    }

    const asOf = Math.min(now, sprintEnd);
    const statusById = new Map((Array.isArray(statuses) ? statuses : [])
        .filter((status) => status?.id != null)
        .map((status) => [String(status.id), status]));
    if (!statusById.size) {
        return unavailable('Jira did not return status categories needed to classify historical issue states.');
    }

    const issueStates = [];
    const statesById = new Map();
    const seenIssueIds = new Set();
    const timeline = new Map();
    const addTimelineEvent = (timestamp, event) => {
        if (!timeline.has(timestamp)) timeline.set(timestamp, []);
        timeline.get(timestamp).push(event);
    };

    for (const issue of issues) {
        const issueId = getId(issue?.id);
        const createdAt = getTimestamp(issue?.fields?.created);
        const currentStatusId = getId(issue?.fields?.status?.id);
        if (!issueId || seenIssueIds.has(issueId) || createdAt == null || !currentStatusId
            || !statusById.has(currentStatusId) || !hasStatusCategory(currentStatusId, statusById)) {
            return unavailable('Jira omitted an issue ID, creation date, or status category needed to verify the burndown.');
        }
        seenIssueIds.add(issueId);

        const histories = historiesByIssueId?.[issueId] || [];
        const changes = [];
        for (const history of histories) {
            for (const item of getHistoryItems(history)) {
                const kind = getChangeKind(item);
                if (!kind) continue;

                const timestamp = getTimestamp(history.created);
                if (timestamp == null || timestamp < createdAt) {
                    return unavailable('A relevant Jira changelog entry has no valid date, so the timeline cannot be ordered safely.');
                }

                if (kind === 'status') {
                    const fromId = getId(item.from);
                    const toId = getId(item.to);
                    if (!fromId || !toId || !statusById.has(fromId) || !statusById.has(toId)
                        || !hasStatusCategory(fromId, statusById) || !hasStatusCategory(toId, statusById)) {
                        return unavailable('A historical status could not be mapped to a Jira status category.');
                    }
                    changes.push({ kind, timestamp, fromId, toId });
                } else {
                    if (!Object.prototype.hasOwnProperty.call(item, 'from')
                        || !Object.prototype.hasOwnProperty.call(item, 'to')) {
                        return unavailable('A sprint membership change is missing its before or after value.');
                    }
                    const fromIds = parseSprintIds(item.from);
                    const toIds = parseSprintIds(item.to);
                    if (!fromIds || !toIds) {
                        return unavailable('A sprint membership change could not be mapped to sprint IDs.');
                    }
                    changes.push({ kind, timestamp, fromIds, toIds });
                }
            }
        }

        changes.sort((left, right) => left.timestamp - right.timestamp);
        const statusChanges = changes.filter((change) => change.kind === 'status');
        const sprintChanges = changes.filter((change) => change.kind === 'sprint');
        if (sprintChanges.length === 0) {
            return unavailable('Jira supplied no sprint membership history for one or more visible issues, so their inclusion dates cannot be verified.');
        }

        let statusState = statusChanges[0]?.fromId || currentStatusId;
        for (const change of statusChanges) {
            if (change.fromId !== statusState) {
                return unavailable('Jira status history is inconsistent for a visible sprint issue.');
            }
            statusState = change.toId;
        }
        if (statusState !== currentStatusId) {
            return unavailable('Jira status history does not match the current visible issue status.');
        }

        let sprintState = sprintChanges[0].fromIds;
        for (const change of sprintChanges) {
            if (!setsMatch(sprintState, change.fromIds)) {
                return unavailable('Jira sprint membership history is inconsistent for a visible sprint issue.');
            }
            sprintState = change.toIds;
        }

        const initialStatusId = statusChanges[0]?.fromId || currentStatusId;
        const initialSprintIds = sprintChanges[0].fromIds;
        const state = {
            id: issueId,
            createdAt,
            exists: createdAt <= sprintStart,
            statusId: initialStatusId,
            isMember: initialSprintIds.includes(String(sprint.id)),
            changes
        };
        statesById.set(issueId, state);

        for (const change of changes) {
            if (change.kind === 'status') {
                if (change.timestamp === createdAt && change.fromId !== initialStatusId) {
                    return unavailable('A status changed at issue creation and its ordering cannot be verified.');
                }
                addTimelineEvent(change.timestamp, { issueId, kind: 'status', fromId: change.fromId, toId: change.toId });
            } else {
                addTimelineEvent(change.timestamp, {
                    issueId,
                    kind: 'sprint',
                    toMember: change.toIds.includes(String(sprint.id))
                });
            }
        }

        if (createdAt > sprintStart && createdAt <= asOf) {
            addTimelineEvent(createdAt, { issueId, kind: 'created' });
        }
        issueStates.push(state);
    }

    for (const state of issueStates) {
        for (const change of state.changes) {
            if (change.timestamp > sprintStart) continue;
            if (change.kind === 'status') state.statusId = change.toId;
            if (change.kind === 'sprint') state.isMember = change.toIds.includes(String(sprint.id));
        }
    }

    const remainingAt = () => issueStates.reduce((total, state) => (
        total + (state.exists && state.isMember && !isDoneStatus(state.statusId, statusById) ? 1 : 0)
    ), 0);
    let remaining = remainingAt();
    const points = [{ timestamp: sprintStart, remaining }];

    const timestamps = [...timeline.keys()]
        .filter((timestamp) => timestamp > sprintStart && timestamp <= asOf)
        .sort((left, right) => left - right);
    for (const timestamp of timestamps) {
        const events = timeline.get(timestamp);
        const eventsByIssue = new Map();
        events.forEach((event) => {
            if (!eventsByIssue.has(event.issueId)) eventsByIssue.set(event.issueId, []);
            eventsByIssue.get(event.issueId).push(event);
        });

        for (const [issueId, issueEvents] of eventsByIssue.entries()) {
            const state = statesById.get(issueId);
            if (!state) continue;
            if (issueEvents.some((event) => event.kind === 'created')) state.exists = true;
            for (const event of issueEvents) {
                if (event.kind === 'status') {
                    if (state.statusId !== event.fromId) {
                        return unavailable('Jira status history could not be applied in chronological order.');
                    }
                    state.statusId = event.toId;
                } else if (event.kind === 'sprint') {
                    state.isMember = event.toMember;
                }
            }
        }

        const nextRemaining = remainingAt();
        if (nextRemaining !== remaining) points.push({ timestamp, remaining: nextRemaining });
        remaining = nextRemaining;
    }

    if (points[points.length - 1].timestamp < asOf) {
        points.push({ timestamp: asOf, remaining });
    }

    return {
        status: 'ready',
        points,
        issueCount: issues.length,
        sprintStart,
        sprintEnd,
        asOf,
        remaining
    };
}
