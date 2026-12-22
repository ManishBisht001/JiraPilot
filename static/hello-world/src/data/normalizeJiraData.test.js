import {
    buildDashboardModel,
    collectBlockingReferences,
    hasIncompleteDashboardData
} from './normalizeJiraData';

const blockingType = {
    name: 'Blocks',
    inward: 'is blocked by',
    outward: 'blocks'
};

function openIssue(key, links = []) {
    return {
        id: key,
        key,
        fields: {
            project: { key: 'APP' },
            resolution: null,
            issuelinks: links
        }
    };
}

function result(issues = []) {
    return { issues, complete: true };
}

function dashboardModel(openIssues, blockerResolutionByKey) {
    return buildDashboardModel({
        rawProjects: [{ id: '1', key: 'APP', name: 'App Project' }],
        totalResult: result(openIssues),
        openResult: result(openIssues),
        completedResult: result(),
        overdueResult: result(),
        dueSoonResult: result(),
        staleResult: result(),
        recentPage: null,
        blockerResolutionByKey,
        blockerLookupComplete: true
    });
}

describe('blocker analytics', () => {
    it('counts only the side explicitly described as blocked by and deduplicates pairs', () => {
        const target = openIssue('APP-1', [
            { type: blockingType, inwardIssue: { key: 'APP-2' } },
            { type: blockingType, inwardIssue: { key: 'APP-2' } },
            { type: blockingType, outwardIssue: { key: 'APP-3' } },
            { type: { name: 'Relates', inward: 'relates to', outward: 'relates to' }, inwardIssue: { key: 'APP-4' } }
        ]);

        const collected = collectBlockingReferences([target]);
        expect(collected.complete).toBe(true);
        expect(collected.references).toEqual([
            { issueKey: 'APP-1', projectKey: 'APP', blockerKey: 'APP-2' }
        ]);
    });

    it('deduplicates blockers and affected issues while attributing counts to the affected project', () => {
        const first = openIssue('APP-1', [{ type: blockingType, inwardIssue: { key: 'APP-9' } }]);
        const second = openIssue('APP-2', [{ type: blockingType, inwardIssue: { key: 'APP-9' } }]);
        const model = dashboardModel([first, second], new Map([['APP-9', true]]));

        expect(model.metrics.unresolvedBlockers.value).toBe(1);
        expect(model.metrics.blocked.value).toBe(2);
        expect(model.healthProjects[0].metrics.unresolvedBlockers.value).toBe(1);
        expect(model.healthProjects[0].metrics.blocked.value).toBe(2);
    });

    it('shows unavailable instead of zero when a linked issue resolution cannot be verified', () => {
        const target = openIssue('APP-1', [{ type: blockingType, inwardIssue: { key: 'APP-9' } }]);
        const model = dashboardModel([target], new Map());

        expect(model.metrics.unresolvedBlockers.value).toBeNull();
        expect(model.metrics.unresolvedBlockers.complete).toBe(false);
        expect(model.healthProjects[0].health.label).toBe('Data incomplete');
    });

    it('keeps verified core dashboard data complete when a Done issue has no resolution date', () => {
        const completedIssue = {
            id: 'APP-10',
            key: 'APP-10',
            fields: { project: { key: 'APP' }, status: { statusCategory: { key: 'done' } }, resolutiondate: null }
        };
        const completeResult = result([]);
        const model = buildDashboardModel({
            rawProjects: [{ id: '1', key: 'APP', name: 'App Project' }],
            totalResult: result([completedIssue]),
            openResult: completeResult,
            completedResult: result([completedIssue]),
            overdueResult: completeResult,
            dueSoonResult: completeResult,
            staleResult: completeResult,
            recentPage: { issues: [], isLast: true },
            blockerResolutionByKey: new Map(),
            blockerLookupComplete: true
        });

        expect(model.completionTrend.status).toBe('unavailable');
        expect(model.completionTrend.message).toMatch(/no valid resolution date/i);
        expect(hasIncompleteDashboardData(model)).toBe(false);
    });

    it('returns explicit reasons when required blocker data is missing', () => {
        const missingLinks = { id: 'APP-1', key: 'APP-1', fields: { project: { key: 'APP' }, resolution: null } };
        const missingResolution = { id: 'APP-2', key: 'APP-2', fields: { project: { key: 'APP' }, issuelinks: [] } };

        expect(collectBlockingReferences([missingLinks]).reasons).toContainEqual(expect.objectContaining({
            code: 'open-issue-links-missing'
        }));
        expect(collectBlockingReferences([missingResolution]).reasons).toContainEqual(expect.objectContaining({
            code: 'open-issue-resolution-missing'
        }));
    });

    it('counts verified resolved blockers as complete zero blockers', () => {
        const target = openIssue('APP-1', [{ type: blockingType, inwardIssue: { key: 'APP-9' } }]);
        const model = dashboardModel([target], new Map([['APP-9', false]]));

        expect(model.metrics.unresolvedBlockers).toEqual({ value: 0, complete: true, note: '' });
        expect(model.metrics.blocked).toEqual({ value: 0, complete: true, note: '' });
    });
});
