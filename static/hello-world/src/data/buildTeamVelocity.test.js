import { buildTeamVelocity } from './buildTeamVelocity';

function sprint(id, completeDate) {
    return {
        id,
        name: `Sprint ${id}`,
        state: 'closed',
        startDate: '2025-01-01T00:00:00.000Z',
        endDate: '2025-01-14T00:00:00.000Z',
        completeDate
    };
}

function issues(count, sprintId) {
    return Array.from({ length: count }, (_, index) => ({
        id: `${sprintId}-${index}`,
        key: `TEST-${sprintId}${index}`,
        fields: { status: { statusCategory: { key: 'done' } } }
    }));
}

describe('buildTeamVelocity', () => {
    it('averages the six most recent fully verified closed sprints and excludes partial counts', () => {
        const sprints = Array.from({ length: 7 }, (_, index) => {
            const month = String(index + 1).padStart(2, '0');
            return sprint(index + 1, `2025-${month}-20T00:00:00.000Z`);
        });
        const results = new Map(sprints.map((item, index) => [String(item.id), {
            issues: issues(index + 1, item.id),
            complete: item.id !== 7
        }]));

        const result = buildTeamVelocity({
            sprints,
            issueResults: results,
            sprintListComplete: true,
            now: new Date('2025-08-01T00:00:00.000Z')
        });

        expect(result.averageSampleCount).toBe(6);
        expect(result.average).toBe(3.5);
        expect(result.rows[0].sprintId).toBe('7');
        expect(result.rows[0].countComplete).toBe(false);
        expect(result.message).toBe('');
    });

    it('explains when fewer than six sprints are fully verifiable', () => {
        const result = buildTeamVelocity({
            sprints: [sprint(1, '2025-01-20T00:00:00.000Z')],
            issueResults: new Map([['1', { issues: issues(0, 1), complete: true }]]),
            sprintListComplete: true,
            now: new Date('2025-02-01T00:00:00.000Z')
        });

        expect(result.average).toBe(0);
        expect(result.averageSampleCount).toBe(1);
        expect(result.message).toMatch(/Only 1 of the requested six/);
    });

    it('does not present an unverified empty issue page as a zero count', () => {
        const result = buildTeamVelocity({
            sprints: [sprint(1, '2025-01-20T00:00:00.000Z')],
            issueResults: new Map([['1', { issues: [], complete: false }]]),
            sprintListComplete: true,
            now: new Date('2025-02-01T00:00:00.000Z')
        });

        expect(result.rows[0].countComplete).toBe(false);
        expect(result.rows[0].countPartial).toBe(false);
        expect(result.rows[0].completedCount).toBe(0);
    });
});
