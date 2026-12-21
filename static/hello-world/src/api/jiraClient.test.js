import { requestJira } from '@forge/bridge';
import { fetchAllSprintIssues } from './jiraClient';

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
