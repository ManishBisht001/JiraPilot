import React from 'react';
import StatePanel from './StatePanel';

function getStatusTone(status) {
    const category = status?.statusCategory?.key;
    if (category === 'done') return 'done';
    if (category === 'new') return 'todo';
    return 'progress';
}

function SprintIssuesTable({ issues, status, errorMessage, onRetry }) {
    return (
        <section className="panel issues-panel sprint-issues-panel">
            <div className="panel-heading">
                <div>
                    <p className="eyebrow">VISIBLE SPRINT WORK</p>
                    <h2>Sprint issues</h2>
                </div>
                {status === 'partial' && <span className="sprint-issue-count">Partial result</span>}
            </div>

            {status === 'loading' && (
                <StatePanel variant="loading" title="Loading sprint issues" message="Fetching every visible issue page from Jira." />
            )}
            {status === 'error' && !issues.length && (
                <StatePanel
                    variant="error"
                    title="Sprint issues could not be loaded"
                    message={errorMessage || 'Jira did not return sprint issues. Check your Jira Software access and issue permissions.'}
                    actionLabel="Retry"
                    onAction={onRetry}
                />
            )}
            {status !== 'loading' && status !== 'error' && issues.length === 0 && (
                <StatePanel
                    variant="empty"
                    title="No visible issues"
                    message={status === 'partial'
                        ? 'Jira stopped returning sprint issue pages before the list was complete. Retry to confirm whether this sprint has visible issues.'
                        : 'Jira returned no issues in this sprint that your account can view.'}
                    actionLabel={status === 'partial' ? 'Retry' : undefined}
                    onAction={status === 'partial' ? onRetry : undefined}
                />
            )}

            {issues.length > 0 && (
                <div className="table-scroll">
                    <table className="issues-table">
                        <thead>
                            <tr>
                                <th scope="col">Issue key</th>
                                <th scope="col">Summary</th>
                                <th scope="col">Status</th>
                                <th scope="col">Type</th>
                            </tr>
                        </thead>
                        <tbody>
                            {issues.map((issue) => {
                                const status = issue.fields?.status;
                                return (
                                    <tr key={issue.id || issue.key}>
                                        <td><span className="issue-key">{issue.key}</span></td>
                                        <td><span className="issue-summary">{issue.fields?.summary || 'Summary unavailable'}</span></td>
                                        <td>
                                            <span className={`status-pill status-pill--${getStatusTone(status)}`}>
                                                {status?.name || 'Status unavailable'}
                                            </span>
                                        </td>
                                        <td>{issue.fields?.issuetype?.name || '—'}</td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>
            )}

            {status === 'partial' && issues.length > 0 && (
                <p className="table-error" role="status">
                    {errorMessage || 'Only part of the sprint issue list could be loaded. Counts and progress are incomplete.'}
                </p>
            )}
        </section>
    );
}

export default SprintIssuesTable;
