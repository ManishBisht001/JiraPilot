import { requestJira } from '@forge/bridge';
import { fetchAllIssues, fetchAllSprintIssues } from './jiraClient';

jest.mock('@forge/bridge', () => ({ requestJira: jest.fn() }));

function response(page) {
    return { ok: true, json: async () => page };
}

describe('fetchAllSprintIssues', () => {
    beforeEach(() => requestJira.mockReset());

    it('collects distinct issue pages until Jira omits the next-page token', async () => {
        requestJira
            .mockResolvedValueOnce(response({ issues: [{ id: '1', key: 'APP-1' }], nextPageToken: 'next' }))
            .mockResolvedValueOnce(response({ issues: [{ id: '2', key: 'APP-2' }] }));

        const result = await fetchAllSprintIssues('10');

        expect(result.complete).toBe(true);
        expect(result.issues.map((issue) => issue.key)).toEqual(['APP-1', 'APP-2']);
        expect(requestJira).toHaveBeenCalledTimes(2);
    });

    it('deduplicates repeated issue rows and marks the sprint data incomplete', async () => {
        const repeatedIssue = { id: '1', key: 'APP-1' };
        requestJira
            .mockResolvedValueOnce(response({ issues: [repeatedIssue], nextPageToken: 'next' }))
            .mockResolvedValueOnce(response({ issues: [{ ...repeatedIssue }] }));

        const result = await fetchAllSprintIssues('10');

        expect(result.issues).toEqual([repeatedIssue]);
        expect(result.complete).toBe(false);
    });
});

describe('fetchAllIssues pagination completeness', () => {
    beforeEach(() => requestJira.mockReset());

    it('reports a missing continuation token before Jira confirms the final page', async () => {
        requestJira.mockResolvedValueOnce(response({ issues: [], isLast: false }));

        const result = await fetchAllIssues({ jql: 'project = APP', fields: ['key'] });

        expect(result.complete).toBe(false);
        expect(result.reason).toEqual(expect.objectContaining({ code: 'pagination-missing-token' }));
    });

    it('reports a repeated continuation token as incomplete', async () => {
        requestJira
            .mockResolvedValueOnce(response({ issues: [], isLast: false, nextPageToken: 'repeat' }))
            .mockResolvedValueOnce(response({ issues: [], isLast: false, nextPageToken: 'repeat' }));

        const result = await fetchAllIssues({ jql: 'project = APP', fields: ['key'] });

        expect(result.complete).toBe(false);
        expect(result.reason).toEqual(expect.objectContaining({ code: 'pagination-repeated-token' }));
        expect(requestJira).toHaveBeenCalledTimes(2);
    });

    it('reports safe page-limit exhaustion as incomplete', async () => {
        requestJira.mockImplementation(() => Promise.resolve(response({
            issues: [],
            isLast: false,
            nextPageToken: `page-${requestJira.mock.calls.length}`
        })));

        const result = await fetchAllIssues({ jql: 'project = APP', fields: ['key'] });

        expect(result.complete).toBe(false);
        expect(result.reason).toEqual(expect.objectContaining({ code: 'pagination-page-limit' }));
        expect(requestJira).toHaveBeenCalledTimes(1000);
    });

    it('completes after a verified final page', async () => {
        requestJira
            .mockResolvedValueOnce(response({ issues: [{ key: 'APP-1' }], isLast: false, nextPageToken: 'next' }))
            .mockResolvedValueOnce(response({ issues: [{ key: 'APP-2' }], isLast: true }));

        const result = await fetchAllIssues({ jql: 'project = APP', fields: ['key'] });

        expect(result.complete).toBe(true);
        expect(result.reason).toBeNull();
        expect(result.issues.map((issue) => issue.key)).toEqual(['APP-1', 'APP-2']);
    });
});
