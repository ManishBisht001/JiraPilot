import { summarizeSprintProgress } from './sprintMetrics';

function issue(statusCategory) {
    return { fields: { status: { statusCategory: statusCategory ? { key: statusCategory } : undefined } } };
}

describe('summarizeSprintProgress', () => {
    it('counts Done issues and calculates progress only with complete pages and statuses', () => {
        expect(summarizeSprintProgress([issue('done'), issue('indeterminate')], true)).toEqual({
            visibleCount: 2,
            completedCount: 1,
            remainingCount: 1,
            completion: 50,
            statusDataComplete: true,
            countsComplete: true
        });
    });

    it('keeps loaded counts but hides the percentage when pagination is incomplete', () => {
        const summary = summarizeSprintProgress([issue('done'), issue('new')], false);
        expect(summary.completedCount).toBe(1);
        expect(summary.remainingCount).toBe(1);
        expect(summary.completion).toBeNull();
        expect(summary.countsComplete).toBe(false);
    });

    it('does not classify issues with missing status categories as remaining work', () => {
        const summary = summarizeSprintProgress([issue('done'), issue(null)], true);
        expect(summary.completedCount).toBeNull();
        expect(summary.remainingCount).toBeNull();
        expect(summary.completion).toBeNull();
        expect(summary.statusDataComplete).toBe(false);
    });
});
