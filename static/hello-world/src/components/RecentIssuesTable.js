import React from 'react';
import Icon from './Icon';
import StatePanel from './StatePanel';

function RecentIssuesTable({ issues, onViewAll, viewAllLabel = 'Load more', loadingMore = false, errorMessage, emptyMessage }) {
    return (
        <section className="panel issues-panel">
            <div className="panel-heading">
                <div>
                    <p className="eyebrow">LATEST ACTIVITY</p>
                    <h2>Recent issues</h2>
                </div>
                {onViewAll && (
                    <button className="text-button" type="button" onClick={onViewAll} disabled={loadingMore}>
                        {viewAllLabel} <Icon name="arrow" size={15} />
                    </button>
                )}
            </div>

            {issues.length ? (
                <div className="table-scroll">
                    <table className="issues-table">
                        <thead>
                            <tr>
                                <th scope="col">Issue key</th>
                                <th scope="col">Summary</th>
                                <th scope="col">Status</th>
                                <th scope="col">Priority</th>
                                <th scope="col">Due date</th>
                            </tr>
                        </thead>
                        <tbody>
                            {issues.map((issue) => (
                                <tr key={issue.key}>
                                    <td><span className="issue-key">{issue.key}</span></td>
                                    <td><span className="issue-summary">{issue.summary}</span></td>
                                    <td><span className={`status-pill status-pill--${issue.statusTone}`}>{issue.status}</span></td>
                                    <td>
                                        <span className={`priority-label priority-label--${issue.priorityKey}`}>
                                            <span className="priority-label__mark" />{issue.priority}
                                        </span>
                                    </td>
                                    <td><span className={issue.isOverdue ? 'due-date due-date--late' : 'due-date'}>{issue.dueDateLabel}</span></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <StatePanel variant="empty" title="No recent issues to show" message={emptyMessage || 'There are no issues visible in this project scope.'} />
            )}
            {errorMessage && <p className="table-error" role="alert">{errorMessage}</p>}
        </section>
    );
}

export default RecentIssuesTable;
