import { buildSprintBurndown } from './buildSprintBurndown';

describe('buildSprintBurndown', () => {
    it('reconstructs remaining issues from verified sprint and status history', () => {
        const result = buildSprintBurndown({
            sprint: {
                id: 10,
                startDate: '2025-01-01T00:00:00.000Z',
                endDate: '2025-01-10T00:00:00.000Z'
            },
            issues: [{
                id: '1',
                fields: {
                    created: '2024-12-01T00:00:00.000Z',
                    status: { id: '2' }
                }
            }],
            historiesByIssueId: {
                1: [
                    { created: '2024-12-02T00:00:00.000Z', items: [{ field: 'Sprint', from: '', to: '[10]' }] },
                    { created: '2025-01-05T00:00:00.000Z', items: [{ field: 'status', from: '1', to: '2' }] }
                ]
            },
            statuses: [
                { id: '1', statusCategory: { key: 'new' } },
                { id: '2', statusCategory: { key: 'done' } }
            ],
            now: Date.parse('2025-01-10T00:00:00.000Z')
        });

        expect(result.status).toBe('ready');
        expect(result.points.map((point) => point.remaining)).toEqual([1, 0, 0]);
        expect(result.remaining).toBe(0);
    });

    it('withholds the chart when sprint membership history is missing', () => {
        const result = buildSprintBurndown({
            sprint: {
                id: 10,
                startDate: '2025-01-01T00:00:00.000Z',
                endDate: '2025-01-10T00:00:00.000Z'
            },
            issues: [{ id: '1', fields: { created: '2024-12-01T00:00:00.000Z', status: { id: '2' } } }],
            historiesByIssueId: { 1: [] },
            statuses: [{ id: '2', statusCategory: { key: 'done' } }],
            now: Date.parse('2025-01-10T00:00:00.000Z')
        });

        expect(result.status).toBe('unavailable');
        expect(result.message).toMatch(/sprint membership history/);
    });
});
