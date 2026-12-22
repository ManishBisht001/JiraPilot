import React from 'react';
import ReactDOM from 'react-dom';
import { act } from 'react-dom/test-utils';
import {
    fetchAllIssues,
    fetchIssuePage,
    fetchProjects,
    JiraApiError
} from '../api/jiraClient';
import useJiraDashboardData, { verifyBlockingIssues } from './useJiraDashboardData';

jest.mock('../api/jiraClient', () => {
    class JiraApiError extends Error {
        constructor(message, { status = null, kind = 'api', cause = null } = {}) {
            super(message);
            this.status = status;
            this.kind = kind;
            this.cause = cause;
        }
    }

    class JiraPartialResultError extends Error {
        constructor(message, items, cause = null, reason = null) {
            super(message);
            this.items = items;
            this.cause = cause;
            this.reason = reason;
        }
    }

    return {
        fetchAllIssues: jest.fn(),
        fetchIssuePage: jest.fn(),
        fetchProjects: jest.fn(),
        JiraApiError,
        JiraPartialResultError
    };
});

const blockingType = { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' };

function linkedOpenIssue() {
    return {
        id: '1',
        key: 'APP-1',
        fields: {
            project: { key: 'APP' },
            resolution: null,
            issuelinks: [{ type: blockingType, inwardIssue: { key: 'APP-9' } }]
        }
    };
}

describe('verifyBlockingIssues diagnostics', () => {
    beforeEach(() => fetchAllIssues.mockReset());

    it.each([
        [403, 'permission'],
        [404, 'not-found'],
        [429, 'rate-limit'],
        [null, 'network']
    ])('retains a safe diagnostic for blocker lookup status %s (%s)', async (status, kind) => {
        fetchAllIssues.mockRejectedValueOnce(new JiraApiError('private bridge detail', { status, kind }));

        const result = await verifyBlockingIssues({ issues: [linkedOpenIssue()], complete: true });

        expect(result.complete).toBe(false);
        expect(result.diagnostics).toEqual(expect.arrayContaining([
            expect.objectContaining({ status, kind, code: 'linked-issue-request-failed' })
        ]));
        expect(result.diagnostics.map((item) => item.message).join(' ')).not.toContain('private bridge detail');
        if (status != null) expect(result.diagnostics[0].message).toContain(`HTTP ${status}`);
    });

    it('keeps missing linked issues and missing resolution fields incomplete', async () => {
        fetchAllIssues
            .mockResolvedValueOnce({ issues: [], complete: true, reason: null })
            .mockResolvedValueOnce({
                issues: [{ key: 'APP-9', fields: { project: { key: 'APP' } } }],
                complete: true,
                reason: null
            });

        const missingIssue = await verifyBlockingIssues({ issues: [linkedOpenIssue()], complete: true });
        const missingResolution = await verifyBlockingIssues({ issues: [linkedOpenIssue()], complete: true });

        expect(missingIssue.complete).toBe(false);
        expect(missingIssue.diagnostics).toEqual(expect.arrayContaining([
            expect.objectContaining({ code: 'linked-issue-not-returned' })
        ]));
        expect(missingResolution.complete).toBe(false);
        expect(missingResolution.diagnostics).toEqual(expect.arrayContaining([
            expect.objectContaining({ code: 'linked-issue-resolution-missing' })
        ]));
    });

    it('retains an incomplete open-issue pagination reason', async () => {
        const reason = {
            code: 'pagination-missing-token',
            kind: 'pagination',
            message: 'Jira did not provide a continuation token.'
        };

        const result = await verifyBlockingIssues({ issues: [], complete: false, reason });

        expect(result.complete).toBe(false);
        expect(result.diagnostics).toContain(reason);
    });
});

describe('dashboard Retry', () => {
    let container;
    let currentData;
    let blockerLookups;

    function DashboardHarness() {
        currentData = useJiraDashboardData('all');
        return null;
    }

    async function flushDataEffects() {
        await act(async () => {
            await new Promise((resolve) => setTimeout(resolve, 0));
            await new Promise((resolve) => setTimeout(resolve, 0));
        });
    }

    beforeEach(() => {
        jest.clearAllMocks();
        container = document.createElement('div');
        document.body.appendChild(container);
        currentData = null;
        blockerLookups = 0;

        fetchProjects.mockResolvedValue([{ id: '1', key: 'APP', name: 'App Project' }]);
        fetchIssuePage.mockResolvedValue({ issues: [], isLast: true });
        fetchAllIssues.mockImplementation(async ({ fields }) => {
            if (fields.includes('issuelinks')) {
                return { issues: [linkedOpenIssue()], complete: true, reason: null };
            }
            if (fields.length === 2 && fields.includes('resolution')) {
                blockerLookups += 1;
                if (blockerLookups === 1) {
                    throw new JiraApiError('private bridge detail', { status: 403, kind: 'permission' });
                }
                return {
                    issues: [{ key: 'APP-9', fields: { project: { key: 'APP' }, resolution: null } }],
                    complete: true,
                    reason: null
                };
            }
            return { issues: [], complete: true, reason: null };
        });
    });

    afterEach(() => {
        act(() => {
            ReactDOM.unmountComponentAtNode(container);
        });
        container.remove();
    });

    it('refetches projects, metrics and linked issues, then clears the warning after verification succeeds', async () => {
        await act(async () => {
            ReactDOM.render(<DashboardHarness />, container);
            await new Promise((resolve) => setTimeout(resolve, 0));
            await new Promise((resolve) => setTimeout(resolve, 0));
        });

        expect(currentData.dashboardStatus).toBe('partial');
        expect(currentData.dashboardError.status).toBe(403);
        expect(currentData.dashboardError.diagnostics[0].message).toContain('HTTP 403');

        const issueRequestCountBeforeRetry = fetchAllIssues.mock.calls.length;
        await act(async () => {
            currentData.refresh();
        });
        await flushDataEffects();

        expect(fetchProjects).toHaveBeenCalledTimes(2);
        expect(fetchAllIssues.mock.calls.length).toBe(issueRequestCountBeforeRetry + 7);
        expect(fetchIssuePage).toHaveBeenCalledTimes(2);
        expect(blockerLookups).toBe(2);
        expect(currentData.dashboardStatus).toBe('ready');
        expect(currentData.dashboardError).toBeNull();
    });
});
