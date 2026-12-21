import { buildDashboardModel, collectBlockingReferences } from './normalizeJiraData';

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
});
